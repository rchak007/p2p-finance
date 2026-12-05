// The platform buys credit checks from the credit agency over x402.
//
// The borrower signs the agency's message in their wallet; the website hands the
// signed request to us; we forward it to the agency's /apply. The agency answers
// 402 with its price; we pay 5 CCD from the platform account (Operator1) with an
// x402 Concordium payment the agency's facilitator sponsors and settles; the agency
// returns the decision. The borrower pays nothing, as with a bank buying a credit report.
//
// Guards before paying: the payee must be the agency agent's owner account (pinned
// in config, the same account the website's badge check pins) and the amount at most
// the agreed price. The x402 client's spend controls enforce the cap again.
import { buildBasicAccountSigner } from '@concordium/web-sdk';
import { CCD_ASSET_IDENTIFIER, CONCORDIUM_TESTNET_CAIP2 } from '@x402/concordium';
import { ExactConcordiumScheme } from '@x402/concordium/exact/client';
import { x402Client } from '@x402/core/client';
import { x402HTTPClient } from '@x402/core/http';
import { loadAccount } from '../../agency/src/chain.ts';
import { HttpError } from './attest.ts';

export type CreditCheckConfig = { agencyUrl: string; payerAccount: string; payTo: string; maxPriceMicro: string };

export class CreditCheckBuyer {
    readonly #cfg: CreditCheckConfig;
    readonly #http: x402HTTPClient;
    readonly payer: string;

    constructor(cfg: CreditCheckConfig) {
        this.#cfg = cfg;
        const acc = loadAccount(cfg.payerAccount);
        this.payer = acc.address.address;
        const client = x402Client
            .fromConfig({
                schemes: [],
                spendControls: {
                    allowedAssets: [{ network: CONCORDIUM_TESTNET_CAIP2, asset: CCD_ASSET_IDENTIFIER, maxAmountPerPayment: cfg.maxPriceMicro }],
                },
            })
            .register(
                CONCORDIUM_TESTNET_CAIP2,
                new ExactConcordiumScheme({ accountAddress: acc.address, signer: buildBasicAccountSigner(acc.privateKey) }),
            );
        this.#http = new x402HTTPClient(client);
    }

    async check(body: { requestId?: unknown; account?: unknown; signature?: unknown }) {
        const url = `${this.#cfg.agencyUrl}/apply`;
        const payload = JSON.stringify({ requestId: body.requestId, account: body.account, signature: body.signature });
        const post = (headers: Record<string, string> = {}) =>
            fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: payload });

        let res = await post();
        if (res.status !== 402) return this.#result(res);

        const required = this.#http.getPaymentRequiredResponse((h) => res.headers.get(h), await res.json());
        const offer = required.accepts.find((r) => r.network === CONCORDIUM_TESTNET_CAIP2 && r.asset === CCD_ASSET_IDENTIFIER);
        if (!offer || offer.payTo !== this.#cfg.payTo) throw new HttpError(502, 'unexpected_payee', 'agency asked to be paid to an unexpected account');
        if (BigInt(offer.amount) > BigInt(this.#cfg.maxPriceMicro)) throw new HttpError(502, 'price_too_high', 'agency price above the agreed limit');

        const paymentPayload = await this.#http.createPaymentPayload({ ...required, accepts: [offer] });
        res = await post(this.#http.encodePaymentSignatureHeader(paymentPayload));
        return this.#result(res);
    }

    async #result(res: Response) {
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
            throw new HttpError(res.status === 402 ? 402 : res.status, String(data.error ?? 'agency_error'), String(data.message ?? `agency returned ${res.status}`));
        }
        return data;
    }
}
