// Everything that touches the Concordium Browser Wallet.
import { detectConcordiumProvider, type WalletApi } from '@concordium/browser-wallet-api-helpers';
import {
    AccountTransactionType,
    CcdAmount,
    ConcordiumGRPCClient,
    ContractAddress,
    Energy,
    ReceiveName,
    TransactionHash,
    type CredentialStatements,
} from '@concordium/web-sdk';
import { requireAgent } from './agents';
import { agency, reads, verifier } from './api';
import { CONFIG, CONTRACT_ERRORS, ERROR_TEXT } from './config';

let api: WalletApi | null = null;

export async function wallet(): Promise<WalletApi> {
    if (api) return api;
    try {
        api = await detectConcordiumProvider(2000);
    } catch {
        throw new Error('Concordium Browser Wallet not found. Install it in Chrome, then reload.');
    }
    return api;
}

export async function connect(): Promise<string> {
    const w = await wallet();
    const accounts = await w.requestAccounts();
    if (!accounts[0]) throw new Error('No account connected.');
    return accounts[0];
}

export async function currentAccount(): Promise<string | undefined> {
    try {
        return await (await wallet()).getMostRecentlySelectedAccount();
    } catch {
        return undefined;
    }
}

const POOL = ContractAddress.create(CONFIG.pool.index, CONFIG.pool.subindex);
let schema: string | null = null;

/** Sends a pool update through the wallet and waits until it is finalized. Returns the tx hash. */
export async function poolUpdate(
    account: string,
    entrypoint: string,
    opts: { amountMicro?: bigint; params?: unknown; energy?: number } = {},
): Promise<string> {
    const w = await wallet();
    if (opts.params !== undefined && !schema) schema = await reads.schema();
    const payload = {
        amount: CcdAmount.fromMicroCcd(opts.amountMicro ?? 0n),
        address: POOL,
        receiveName: ReceiveName.fromString(`p2p-lending.${entrypoint}`),
        maxContractExecutionEnergy: Energy.create(opts.energy ?? 10_000),
    };
    const hash =
        opts.params === undefined
            ? await w.sendTransaction(account, AccountTransactionType.Update, payload)
            : await w.sendTransaction(account, AccountTransactionType.Update, payload, opts.params as never, {
                  type: 'module',
                  value: schema!,
              });
    await finalized(hash);
    return hash;
}

async function finalized(hash: string): Promise<void> {
    const w = await wallet();
    const client = new ConcordiumGRPCClient(w.grpcTransport);
    const th = TransactionHash.fromHexString(hash);
    for (let i = 0; ; i++) {
        try {
            const outcome = await client.waitForTransactionFinalization(th, 120_000);
            const s = outcome.summary as {
                type?: string;
                transactionType?: string;
                rejectReason?: { tag?: string; rejectReason?: number };
            };
            if (s.type === 'accountTransaction' && s.transactionType === 'failed') {
                const r = s.rejectReason;
                if (r?.tag === 'RejectedReceive' && typeof r.rejectReason === 'number') {
                    const name = CONTRACT_ERRORS[-r.rejectReason - 1] ?? `error ${r.rejectReason}`;
                    throw new Error(ERROR_TEXT[name] ?? `The pool rejected the transaction: ${name}`);
                }
                throw new Error(`Transaction failed: ${r?.tag ?? 'unknown reason'}`);
            }
            return;
        } catch (e) {
            // The node may not know the transaction for a moment after submission.
            if ((e as { code?: string }).code === 'NOT_FOUND' && i < 50) {
                await new Promise((r) => setTimeout(r, 500));
                continue;
            }
            throw e;
        }
    }
}

/** Proves account ownership to the credit agency and returns its decision. */
export async function checkCredit(account: string) {
    await requireAgent('agency');
    await requireAgent('verifier');
    const { requestId, message } = await agency.start(account);
    const signature = await (await wallet()).signMessage(account, message);
    // The platform's verifier forwards the signed request and pays the agency 5 CCD over x402.
    return verifier.creditCheck(requestId, account, signature);
}

/** Adds the tier credential to the wallet. The wallet makes the holder key; the agency registers it. */
export async function addTierCredential(issueToken: string, tier: number): Promise<void> {
    await requireAgent('agency');
    const w = await wallet();
    const issuer = `did:ccd:${CONFIG.network}:sci:${CONFIG.registry.index}:${CONFIG.registry.subindex}/issuer`;
    await w.addWeb3IdCredential(
        {
            $schema: './JsonSchema2023-p2p-tier.json',
            type: ['VerifiableCredential', 'ConcordiumVerifiableCredential', CONFIG.credentialType],
            issuer,
            issuanceDate: new Date().toISOString(),
            credentialSubject: { attributes: { tier: BigInt(tier) } },
            credentialSchema: { id: CONFIG.credentialSchemaUrl, type: 'JsonSchema2023' },
        },
        { url: CONFIG.credentialMetadataUrl },
        async (holderDid) => {
            const r = await agency.issue(issueToken, holderDid);
            return { proof: r.proof as never, randomness: r.randomness };
        },
    );
}

/** The verifier's statements arrive as plain JSON; give range bounds and issuers back their SDK types. */
function toWalletStatements(json: unknown[]): CredentialStatements {
    return json.map((s) => {
        const st = s as { idQualifier: { type: string; issuers: unknown[] }; statement: Record<string, unknown>[] };
        if (st.idQualifier.type !== 'sci') return st;
        return {
            idQualifier: {
                type: 'sci',
                issuers: st.idQualifier.issuers.map((i) => {
                    const c = i as { index: number; subindex: number };
                    return ContractAddress.create(c.index, c.subindex);
                }),
            },
            statement: st.statement.map((a) => ({
                ...a,
                ...(typeof a.lower === 'number' ? { lower: BigInt(a.lower) } : {}),
                ...(typeof a.upper === 'number' ? { upper: BigInt(a.upper) } : {}),
            })),
        };
    }) as unknown as CredentialStatements;
}

export async function prove(challenge: string, statements: unknown[]): Promise<string> {
    const p = await (await wallet()).requestVerifiablePresentation(challenge, toWalletStatements(statements));
    return p.toString();
}
