import {
    AccountAddress,
    AccountCredentialDID,
    ContractAddress,
    ContractDataDID,
    CredentialStatus,
    IdentityProviderDID,
    Parameter,
    PublicKeyDID,
    ReceiveName,
    ReturnValue,
    VerifiablePresentation,
    getPublicData,
    verifyPresentation,
    type ConcordiumGRPCClient,
    type CryptographicParameters,
    type Network,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { attestationBytes, borrowMessage, decodeOptionLoan, type Attestation, type ContractRef, type Loan } from './message.ts';

/** One credential from a presentation whose proofs have been checked. */
export type VerifiedCredential =
    | { kind: 'account'; issuer: number; account: string; status: CredentialStatus; statement: unknown[] }
    | { kind: 'web3'; registry: ContractRef; holder: string; status: CredentialStatus; statement: unknown[] };

export type VerifiedPresentation = { challenge: string; credentials: VerifiedCredential[] };

/** Everything the verifier needs from the chain. Faked in tests. */
export interface Chain {
    /** Checks every proof and fetches credential status. Throws if any proof is invalid. */
    verifyPresentation(json: string): Promise<VerifiedPresentation>;
    loanOf(pool: ContractRef, borrower: string): Promise<Loan | null>;
}

export class GrpcChain implements Chain {
    readonly #grpc: ConcordiumGRPCClient;

    get client(): ConcordiumGRPCClient {
        return this.#grpc;
    }
    readonly #network: Network;
    #globalContext: CryptographicParameters | undefined;

    constructor(host: string, port: number, network: Network) {
        this.#grpc = new ConcordiumGRPCNodeClient(host, port, credentials.createSsl(), { timeout: 15_000 });
        this.#network = network;
    }

    async verifyPresentation(json: string): Promise<VerifiedPresentation> {
        const presentation = VerifiablePresentation.fromString(json);
        // Resolves issuers and statuses on-chain and checks the network in every DID.
        const publicData = await getPublicData(this.#grpc, this.#network, presentation);
        this.#globalContext ??= await this.#grpc.getCryptographicParameters();
        const request = verifyPresentation(
            presentation,
            this.#globalContext,
            publicData.map((p) => p.inputs),
        );
        const credentials = await Promise.all(
            presentation.verifiableCredential.map(async (vc, i): Promise<VerifiedCredential> => {
                const statement = request.credentialStatements[i].statement as unknown[];
                const status = publicData[i].status;
                if ('commitments' in vc.credentialSubject.proof) {
                    const issuer = ContractDataDID.fromJSON(vc.issuer);
                    return {
                        kind: 'web3',
                        registry: { index: issuer.address.index, subindex: issuer.address.subindex },
                        holder: PublicKeyDID.fromJSON(vc.credentialSubject.id).key,
                        status,
                        statement,
                    };
                }
                const { credId } = AccountCredentialDID.fromJSON(vc.credentialSubject.id);
                const info = await this.#grpc.getAccountInfo(credId);
                return {
                    kind: 'account',
                    issuer: IdentityProviderDID.fromJSON(vc.issuer).index,
                    account: AccountAddress.toBase58(info.accountAddress),
                    status,
                    statement,
                };
            }),
        );
        return { challenge: request.challenge, credentials };
    }

    async loanOf(pool: ContractRef, borrower: string): Promise<Loan | null> {
        const res = await this.#invoke(pool, 'loanOf', AccountAddress.fromBase58(borrower).decodedAddress);
        return decodeOptionLoan(res);
    }

    /** Startup check: our message bytes must equal the contract's `borrowMessage` view. */
    async checkBorrowMessage(pool: ContractRef): Promise<void> {
        const sample: Attestation = { borrower: new Uint8Array(32).fill(3), tier: 1, expiry: 1n, nonce: 42n };
        const raw = await this.#invoke(pool, 'borrowMessage', attestationBytes(sample));
        // Return value is Vec<u8>: u32 length prefix, then the bytes.
        const onChain = Buffer.from(raw).subarray(4);
        if (!onChain.equals(borrowMessage(pool, sample))) {
            throw new Error('borrowMessage mismatch between verifier and pool contract');
        }
    }

    async #invoke(pool: ContractRef, entry: string, param: Uint8Array): Promise<Uint8Array> {
        const res = await this.#grpc.invokeContract({
            contract: ContractAddress.create(pool.index, pool.subindex),
            method: ReceiveName.fromString(`p2p-lending.${entry}`),
            parameter: Parameter.fromBuffer(Uint8Array.from(param).buffer),
        });
        if (res.tag !== 'success' || !res.returnValue) {
            throw new Error(`invoke ${entry} failed: ${JSON.stringify(res, (_k, v) => (typeof v === 'bigint' ? String(v) : v))}`);
        }
        return ReturnValue.toBuffer(res.returnValue);
    }
}
