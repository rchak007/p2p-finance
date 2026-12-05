import { randomBytes } from 'node:crypto';
import { AccountAddress, CredentialStatus } from '@concordium/web-sdk';
import type { Chain, VerifiedCredential } from './chain.ts';
import type { ChallengeStore } from './challenges.ts';
import { borrowMessage, type ContractRef } from './message.ts';
import type { RecordStore } from './records.ts';
import type { Ed25519Signer } from './signer.ts';
import { borrowerStatements, lenderStatements, sameStatements, statementsToJSON, type StatementPolicy } from './statements.ts';

export class HttpError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export type Verifier = {
    chain: Chain;
    signer: Ed25519Signer;
    challenges: ChallengeStore;
    records: RecordStore;
    policy: StatementPolicy;
    pool: ContractRef;
    attestationTtlMs: number;
    now: () => number;
};

export function issueChallenge(v: Verifier, tier: unknown) {
    if (typeof tier !== 'number' || !Number.isInteger(tier) || tier < 1 || tier > v.policy.maxTier) {
        throw new HttpError(400, 'bad_tier', `tier must be an integer 1..${v.policy.maxTier}`);
    }
    const statements = borrowerStatements(v.policy, tier);
    const c = v.challenges.issue(tier, statements, v.now());
    return { challenge: c.id, tier, statements: statementsToJSON(statements), expiresAt: new Date(c.expiresAt).toISOString() };
}

/** Challenges with tier 0 are lender identity checks; borrower challenges are tier 1+. */
const LENDER = 0;

async function verifiedPresentation(v: Verifier, challengeId: string, presentation: unknown) {
    const json = typeof presentation === 'string' ? presentation : JSON.stringify(presentation ?? null);
    let verified;
    try {
        verified = await v.chain.verifyPresentation(json);
    } catch (e) {
        throw new HttpError(400, 'invalid_presentation', `presentation did not verify: ${(e as Error).message}`);
    }
    if (verified.challenge !== challengeId) throw new HttpError(400, 'wrong_challenge', 'presentation answers a different challenge');
    return verified;
}

export function issueLenderChallenge(v: Verifier) {
    const statements = lenderStatements(v.policy);
    const c = v.challenges.issue(LENDER, statements, v.now());
    return { challenge: c.id, statements: statementsToJSON(statements), expiresAt: new Date(c.expiresAt).toISOString() };
}

/**
 * The lender check: one Concordium ID proving age >= minAge from an accepted
 * identity provider. Returns only the account that proved it. Nothing is stored.
 */
export async function verifyLender(v: Verifier, body: { challenge?: unknown; presentation?: unknown }) {
    if (typeof body.challenge !== 'string') throw new HttpError(400, 'bad_request', 'challenge is required');
    const challenge = v.challenges.take(body.challenge, v.now());
    if (!challenge) throw new HttpError(400, 'unknown_challenge', 'challenge unknown, used or expired');
    if (challenge.tier !== LENDER) throw new HttpError(400, 'wrong_challenge', 'that challenge is for borrowing');
    const verified = await verifiedPresentation(v, challenge.id, body.presentation);

    const [account, ...rest] = verified.credentials;
    if (!account || rest.length || account.kind !== 'account') {
        throw new HttpError(400, 'wrong_credentials', 'expected exactly one Concordium ID');
    }
    if (!v.policy.identityProviders.includes(account.issuer)) {
        throw new HttpError(403, 'untrusted_identity_provider', 'identity provider not accepted');
    }
    if (account.status !== CredentialStatus.Active) {
        throw new HttpError(403, 'credential_not_active', `account credential is ${CredentialStatus[account.status]}`);
    }
    const expected = challenge.statements.find((s) => s.idQualifier.type === 'cred')?.statement;
    if (!sameStatements(account.statement, expected)) {
        throw new HttpError(400, 'wrong_statements', 'proved statements differ from the ones requested');
    }
    return { verified: true, account: account.account, minAge: v.policy.minAge, verifiedAt: new Date(v.now()).toISOString() };
}

const sameContract = (a: ContractRef, b: ContractRef) => a.index === b.index && a.subindex === b.subindex;

/** Random nonce below 2^53, so it survives JSON numbers in wallets and frontends. */
function freshNonce(v: Verifier): bigint {
    for (;;) {
        const n = randomBytes(8).readBigUInt64LE() & ((1n << 53n) - 1n);
        if (n !== 0n && !v.records.has(n.toString())) return n;
    }
}

/**
 * Check the borrower's presentation against the challenge, then sign an
 * attestation for the account that made it. The response never contains the
 * credential; only the private record does.
 */
export async function attest(v: Verifier, body: { challenge?: unknown; presentation?: unknown }) {
    if (typeof body.challenge !== 'string') throw new HttpError(400, 'bad_request', 'challenge is required');
    const challenge = v.challenges.take(body.challenge, v.now());
    if (!challenge) throw new HttpError(400, 'unknown_challenge', 'challenge unknown, used or expired');

    if (challenge.tier === LENDER) throw new HttpError(400, 'wrong_challenge', 'that challenge is for the lender check');
    const verified = await verifiedPresentation(v, challenge.id, body.presentation);

    const accounts = verified.credentials.filter((c) => c.kind === 'account');
    const tiers = verified.credentials.filter((c) => c.kind === 'web3');
    if (accounts.length !== 1 || tiers.length !== 1 || verified.credentials.length !== 2) {
        throw new HttpError(400, 'wrong_credentials', 'expected exactly one Concordium ID and one tier credential');
    }
    const account = accounts[0] as Extract<VerifiedCredential, { kind: 'account' }>;
    const tierCred = tiers[0] as Extract<VerifiedCredential, { kind: 'web3' }>;

    if (!sameContract(tierCred.registry, v.policy.registry)) {
        throw new HttpError(403, 'untrusted_issuer', 'tier credential is not from the trusted registry');
    }
    if (!v.policy.identityProviders.includes(account.issuer)) {
        throw new HttpError(403, 'untrusted_identity_provider', 'identity provider not accepted');
    }
    for (const c of [account, tierCred]) {
        if (c.status !== CredentialStatus.Active) {
            throw new HttpError(403, 'credential_not_active', `${c.kind} credential is ${CredentialStatus[c.status]}`);
        }
    }
    const expected = {
        web3: challenge.statements.find((s) => s.idQualifier.type === 'sci')?.statement,
        account: challenge.statements.find((s) => s.idQualifier.type === 'cred')?.statement,
    };
    if (!sameStatements(tierCred.statement, expected.web3) || !sameStatements(account.statement, expected.account)) {
        throw new HttpError(400, 'wrong_statements', 'proved statements differ from the ones requested');
    }

    const now = v.now();
    const nonce = freshNonce(v);
    const expiry = now + v.attestationTtlMs;
    const borrower = AccountAddress.fromBase58(account.account);
    const signature = v.signer.sign(
        borrowMessage(v.pool, { borrower: borrower.decodedAddress, tier: challenge.tier, expiry: BigInt(expiry), nonce }),
    );

    v.records.put({
        nonce: nonce.toString(),
        borrower: account.account,
        tier: challenge.tier,
        credential: {
            registry: { index: tierCred.registry.index.toString(), subindex: tierCred.registry.subindex.toString() },
            holder: tierCred.holder,
        },
        expiry,
        status: 'pending',
        createdAt: now,
    });

    return {
        pool: { index: Number(v.pool.index), subindex: Number(v.pool.subindex) },
        // Contract-schema JSON for BorrowParams, minus `amount`, which the borrower chooses.
        attestation: { borrower: account.account, tier: challenge.tier, expiry: new Date(expiry).toISOString(), nonce: Number(nonce) },
        signature: signature.toString('hex'),
        expiresAt: new Date(expiry).toISOString(),
    };
}
