// Real implementations of AgencyChain and Issuer.
import {
    AccountAddress,
    CIS4Contract,
    ContractAddress,
    Energy,
    Parameter,
    ReceiveName,
    TransactionHash,
    buildBasicAccountSigner,
    verifyMessageSignature,
    type AccountTransactionSignature,
    type ConcordiumGRPCClient,
} from '@concordium/web-sdk';
import { decodeOptionLoan } from '../../verifier/src/message.ts';
import type { AgencyChain, ContractRef, Issuer } from './agency.ts';
import { HttpError } from './agency.ts';
import type { Account } from './chain.ts';

export class GrpcAgencyChain implements AgencyChain {
    readonly #client: ConcordiumGRPCClient;
    readonly #registry: ContractRef;
    readonly #issuer: Account;

    constructor(client: ConcordiumGRPCClient, registry: ContractRef, issuer: Account) {
        this.#client = client;
        this.#registry = registry;
        this.#issuer = issuer;
    }

    async verifyAccountSignature(account: string, message: string, signature: unknown): Promise<boolean> {
        if (!signature || typeof signature !== 'object') return false;
        const info = await this.#client.getAccountInfo(AccountAddress.fromBase58(account));
        return verifyMessageSignature(message, signature as AccountTransactionSignature, info);
    }

    async loanOf(pool: ContractRef, account: string) {
        const r = await this.#client.invokeContract({
            contract: ContractAddress.create(pool.index, pool.subindex),
            method: ReceiveName.fromString('p2p-lending.loanOf'),
            parameter: Parameter.fromBuffer(Uint8Array.from(AccountAddress.fromBase58(account).decodedAddress).buffer),
        });
        if (r.tag !== 'success' || !r.returnValue) throw new Error(`loanOf failed: ${r.tag}`);
        const loan = decodeOptionLoan(r.returnValue.buffer);
        return loan && { nonce: loan.nonce, defaulted: loan.defaulted, remaining: loan.totalDue - loan.repaid };
    }

    async revoke(holderPublicKey: string, reason: string): Promise<string> {
        const contract = await CIS4Contract.create(
            this.#client,
            ContractAddress.create(this.#registry.index, this.#registry.subindex),
        );
        const hash = await contract.revokeCredentialAsIssuer(
            buildBasicAccountSigner(this.#issuer.privateKey),
            { senderAddress: this.#issuer.address, energy: Energy.create(10_000) },
            holderPublicKey,
            reason.slice(0, 250),
        );
        const outcome = await this.#client.waitForTransactionFinalization(hash, 120_000);
        const s = outcome.summary as { type?: string; transactionType?: string } | null;
        if (s?.type !== 'accountTransaction' || s.transactionType !== 'update') {
            throw new Error(`revoke failed: ${TransactionHash.toHexString(hash)}`);
        }
        return TransactionHash.toHexString(hash);
    }
}

/** Client for Concordium's web3id-issuer (`POST /v0/issue`). */
export class HttpIssuer implements Issuer {
    readonly #url: string;
    readonly #metadataUrl: string;
    readonly #attribute: string;

    constructor(url: string, credentialMetadataUrl: string, attribute = 'tier') {
        this.#url = url.replace(/\/$/, '');
        this.#metadataUrl = credentialMetadataUrl;
        this.#attribute = attribute;
    }

    async issue(holderDid: string, tier: number) {
        const res = await fetch(`${this.#url}/v0/issue`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                credentialSubject: { id: holderDid, attributes: { [this.#attribute]: tier } },
                validFrom: new Date().toISOString(),
                holderRevocable: true,
                metadataUrl: { url: this.#metadataUrl, hash: null },
            }),
            signal: AbortSignal.timeout(120_000),
        });
        if (!res.ok) throw new HttpError(502, 'issuer_failed', `credential issuer answered ${res.status}: ${await res.text()}`);
        const r = (await res.json()) as { txHash: string; credential: { proof: unknown; randomness: unknown } };
        return { txHash: r.txHash, proof: r.credential.proof, randomness: r.credential.randomness };
    }
}
