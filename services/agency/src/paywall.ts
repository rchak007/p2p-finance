// x402 paywall for the agency's credit check: 5 CCD per check, paid to the agency
// (Agency1) by whoever asks, which in this app is the platform's verifier agent.
import { CCD_ASSET_IDENTIFIER, CONCORDIUM_TESTNET_CAIP2 } from '@x402/concordium';
import { ExactConcordiumScheme } from '@x402/concordium/exact/server';
import {
    HTTPFacilitatorClient,
    decodePaymentSignatureHeader,
    encodePaymentRequiredHeader,
    encodePaymentResponseHeader,
} from '@x402/core/http';
import { x402ResourceServer } from '@x402/core/server';

export const CREDIT_CHECK_PRICE_MICRO = '5000000';

type Requirements = Awaited<ReturnType<x402ResourceServer['buildPaymentRequirements']>>;
type Payload = ReturnType<typeof decodePaymentSignatureHeader>;

export type Charge =
    | { paid: false; status: 402; headers: Record<string, string>; body: unknown }
    | { paid: true; payload: Payload; requirements: Requirements[number] };

export class Paywall {
    readonly #server: x402ResourceServer;
    readonly #requirements: Requirements;
    readonly #resource: { url: string; description: string; mimeType: string };

    private constructor(server: x402ResourceServer, requirements: Requirements, resourceUrl: string) {
        this.#server = server;
        this.#requirements = requirements;
        this.#resource = { url: resourceUrl, description: 'P2P Credit Agency credit check (5 CCD)', mimeType: 'application/json' };
    }

    static async create(facilitatorUrl: string, payTo: string, resourceUrl: string): Promise<Paywall> {
        const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: facilitatorUrl })).register(
            CONCORDIUM_TESTNET_CAIP2,
            new ExactConcordiumScheme(),
        );
        await server.initialize();
        const requirements = await server.buildPaymentRequirements({
            scheme: 'exact',
            network: CONCORDIUM_TESTNET_CAIP2,
            payTo,
            price: { amount: CREDIT_CHECK_PRICE_MICRO, asset: CCD_ASSET_IDENTIFIER },
            maxTimeoutSeconds: 300,
        });
        return new Paywall(server, requirements, resourceUrl);
    }

    async #required(error?: string): Promise<Charge> {
        const pr = await this.#server.createPaymentRequiredResponse(this.#requirements, this.#resource, error);
        return { paid: false, status: 402, headers: { 'payment-required': encodePaymentRequiredHeader(pr) }, body: pr };
    }

    /** Step 1: is there a payment, and does it verify? Nothing is submitted yet. */
    async check(paymentHeader: string | undefined): Promise<Charge> {
        if (!paymentHeader) return this.#required();
        let payload: Payload;
        try {
            payload = decodePaymentSignatureHeader(paymentHeader);
        } catch {
            return this.#required('malformed payment header');
        }
        const requirements = this.#server.findMatchingRequirements(this.#requirements, payload);
        if (!requirements) return this.#required('payment does not match the requirements');
        const v = await this.#server.verifyPayment(payload, requirements);
        if (!v.isValid) return this.#required(v.invalidReason ?? 'payment did not verify');
        return { paid: true, payload, requirements };
    }

    /** Step 2, after the work succeeded: the facilitator submits the payment and waits for finalization. */
    async settle(c: Extract<Charge, { paid: true }>) {
        const s = await this.#server.settlePayment(c.payload, c.requirements);
        return { ok: s.success, transaction: s.transaction, payer: s.payer, error: s.errorReason, header: encodePaymentResponseHeader(s) };
    }
}
