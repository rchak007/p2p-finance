// The credit agency's three jobs, with chain and issuer access behind interfaces
// so they can be tested without a network.
//
// 1. apply:   the borrower proves they control the account (wallet signMessage over
//             a one-time message), the bureau decides, and an approval comes with a
//             single-use issue token.
// 2. issue:   the wallet hands over the holder key it generated; the agency asks
//             Concordium's web3id-issuer to register the tier credential and returns
//             the commitment proof and randomness for the wallet to store.
// 3. default: the verifier reports a defaulted loan. The agency checks the report's
//             signature and the Defaulted state on-chain, then revokes the credential,
//             marks the credit file and refers the debt to collections.
//
// The agency never sees loans otherwise. It learns about an account's borrowing
// only through a default report.
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { Bureau, decide, type Decision } from './bureau.ts';
import { JsonStore, appendJsonl } from './store.ts';

export class HttpError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export type ContractRef = { index: bigint; subindex: bigint };

export interface AgencyChain {
    /** True when `signature` (wallet signMessage output) is valid for `message` under `account`'s keys. */
    verifyAccountSignature(account: string, message: string, signature: unknown): Promise<boolean>;
    /** The pool's stored loan for `account`, or null. */
    loanOf(pool: ContractRef, account: string): Promise<{ nonce: bigint; defaulted: boolean; remaining: bigint } | null>;
    /** Revokes a credential in our registry. Returns the transaction hash. */
    revoke(holderPublicKey: string, reason: string): Promise<string>;
}

export interface Issuer {
    /** Registers a tier credential for this holder DID and returns what the wallet needs. */
    issue(holderDid: string, tier: number): Promise<{ txHash: string; proof: unknown; randomness: unknown }>;
}

export type CredentialRecord = {
    holder: string; // holder public key, hex
    account: string;
    tier: number;
    txHash: string;
    issuedAt: string;
    revoked?: { txHash: string; at: string; reason: string };
};

export type Agency = {
    chain: AgencyChain;
    issuer: Issuer;
    bureau: Bureau;
    credentials: JsonStore<Record<string, CredentialRecord>>;
    reports: JsonStore<Record<string, { at: string; borrower: string }>>;
    collectionsFile: string;
    registry: ContractRef;
    network: 'testnet' | 'mainnet';
    verifierPublicKey: string;
    /** Pools whose default reports we accept ("index,subindex"). */
    pools: string[];
    challengeTtlMs: number;
    tokenTtlMs: number;
    now: () => number;
    // in-memory, single use
    challenges: Map<string, { account: string; message: string; expiresAt: number }>;
    tokens: Map<string, { account: string; tier: number; expiresAt: number }>;
};

const ACCOUNT_RE = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

function account(v: unknown): string {
    if (typeof v !== 'string' || !ACCOUNT_RE.test(v)) throw new HttpError(400, 'bad_account', 'account must be a base58 account address');
    return v;
}

export function startApplication(a: Agency, body: Record<string, unknown>) {
    const acc = account(body.account);
    const now = a.now();
    for (const [k, c] of a.challenges) if (c.expiresAt <= now) a.challenges.delete(k);
    const id = randomBytes(16).toString('hex');
    const expiresAt = now + a.challengeTtlMs;
    const message = [
        'P2P Credit Agency: credit check',
        `Account: ${acc}`,
        `Request: ${id}`,
        `Expires: ${new Date(expiresAt).toISOString()}`,
    ].join('\n');
    a.challenges.set(id, { account: acc, message, expiresAt });
    return { requestId: id, message, expiresAt: new Date(expiresAt).toISOString() };
}

export type ApplyResult =
    | { approved: true; band: 'good' | 'fair'; tier: number; issueToken: string; expiresAt: string }
    | { approved: false; band: string; reason: string };

export async function apply(a: Agency, body: Record<string, unknown>): Promise<ApplyResult> {
    const id = typeof body.requestId === 'string' ? body.requestId : '';
    const c = a.challenges.get(id);
    a.challenges.delete(id);
    if (!c || c.expiresAt <= a.now()) throw new HttpError(400, 'unknown_request', 'request expired or unknown; start again');
    if (body.account !== c.account) throw new HttpError(400, 'wrong_account', 'account does not match the request');
    const ok = await a.chain.verifyAccountSignature(c.account, c.message, body.signature).catch(() => false);
    if (!ok) throw new HttpError(401, 'bad_signature', 'the signature does not match this account');

    const d: Decision = decide(a.bureau.get(c.account));
    if (!d.approved) return { approved: false, band: d.band, reason: d.reason };
    const token = randomBytes(24).toString('hex');
    const expiresAt = a.now() + a.tokenTtlMs;
    a.tokens.set(token, { account: c.account, tier: d.tier, expiresAt });
    return { approved: true, band: d.band, tier: d.tier, issueToken: token, expiresAt: new Date(expiresAt).toISOString() };
}

export async function issue(a: Agency, body: Record<string, unknown>) {
    const token = typeof body.issueToken === 'string' ? body.issueToken : '';
    const t = a.tokens.get(token);
    a.tokens.delete(token);
    if (!t || t.expiresAt <= a.now()) throw new HttpError(400, 'unknown_token', 'approval expired or already used; apply again');
    const did = typeof body.holderDid === 'string' ? body.holderDid : '';
    const m = /^did:ccd:(testnet|mainnet):pkc:([0-9a-f]{64})$/.exec(did);
    if (!m || m[1] !== a.network) throw new HttpError(400, 'bad_holder', `holderDid must be did:ccd:${a.network}:pkc:<key>`);
    const r = await a.issuer.issue(did, t.tier);
    a.credentials.update((all) => ({
        ...all,
        [m[2]]: { holder: m[2], account: t.account, tier: t.tier, txHash: r.txHash, issuedAt: new Date(a.now()).toISOString() },
    }));
    return { txHash: r.txHash, tier: t.tier, proof: r.proof, randomness: r.randomness };
}

function verifierSignatureOk(publicKeyHex: string, body: Buffer, signatureHex: string): boolean {
    if (!/^[0-9a-f]{128}$/i.test(signatureHex)) return false;
    const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKeyHex, 'hex')]);
    const key = createPublicKey({ key: spki, format: 'der', type: 'spki' });
    return verify(null, body, key, Buffer.from(signatureHex, 'hex'));
}

type Report = {
    type: string;
    pool: { index: string; subindex: string };
    borrower: string;
    nonce: string;
    tier: number;
    credential: { registry: { index: string; subindex: string }; holder: string };
    remainingMicroCcd: string;
};

export async function handleDefault(a: Agency, raw: Buffer, headers: Record<string, string | string[] | undefined>) {
    if (headers['x-verifier-key'] !== a.verifierPublicKey) throw new HttpError(401, 'unknown_verifier', 'report not from our verifier');
    const sig = String(headers['x-verifier-signature'] ?? '');
    if (!verifierSignatureOk(a.verifierPublicKey, raw, sig)) throw new HttpError(401, 'bad_signature', 'report signature invalid');

    let r: Report;
    try {
        r = JSON.parse(raw.toString('utf8'));
    } catch {
        throw new HttpError(400, 'bad_json', 'body must be JSON');
    }
    if (r.type !== 'p2pfinance.default.v1') throw new HttpError(400, 'bad_type', 'unknown report type');
    const poolKey = `${r.pool?.index},${r.pool?.subindex}`;
    if (!a.pools.includes(poolKey)) throw new HttpError(400, 'unknown_pool', `pool ${poolKey} is not one we accept reports for`);
    const reg = r.credential?.registry;
    if (`${reg?.index},${reg?.subindex}` !== `${a.registry.index},${a.registry.subindex}`) {
        throw new HttpError(400, 'not_our_credential', 'credential is from another registry');
    }
    const holder = String(r.credential?.holder ?? '');
    if (!/^[0-9a-f]{64}$/.test(holder)) throw new HttpError(400, 'bad_holder', 'credential holder must be a hex public key');
    account(r.borrower);

    const key = `${poolKey}:${r.nonce}`;
    if (a.reports.read()[key]) return { status: 'already_handled' };

    // Trust, but check: the loan must be marked defaulted on-chain right now.
    const loan = await a.chain.loanOf({ index: BigInt(r.pool.index), subindex: BigInt(r.pool.subindex) }, r.borrower);
    if (!loan || !loan.defaulted || loan.nonce.toString() !== r.nonce) {
        throw new HttpError(409, 'not_defaulted', 'the pool does not show this loan as defaulted');
    }

    const at = new Date(a.now()).toISOString();
    const rec = a.credentials.read()[holder];
    const person = rec?.account ?? r.borrower;

    // 1. Revoke the tier credential.
    const reason = `loan default ${key}`;
    const revokeTx = rec?.revoked?.txHash ?? (await a.chain.revoke(holder, reason));
    if (rec && !rec.revoked) {
        a.credentials.update((all) => ({ ...all, [holder]: { ...rec, revoked: { txHash: revokeTx, at, reason } } }));
    }
    // 2. Mark the credit file.
    const file = a.bureau.recordDefault(person, { pool: poolKey, nonce: r.nonce, remainingMicroCcd: loan.remaining.toString(), at });
    // 3. Refer to collections (off-chain; here, a referral log).
    appendJsonl(a.collectionsFile, {
        type: 'collections.referral.v1',
        account: person,
        pool: poolKey,
        nonce: r.nonce,
        amountMicroCcd: loan.remaining.toString(),
        repayTo: `pool ${poolKey}, repay entrypoint, from ${r.borrower}`,
        at,
    });
    a.reports.update((all) => ({ ...all, [key]: { at, borrower: r.borrower } }));
    console.log(`default ${key}: credential revoked (${revokeTx}), score now ${file.score}, referred to collections`);
    return { status: 'handled', revokeTx, referredToCollections: true };
}
