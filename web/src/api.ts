// Calls to our two backends. The verifier also serves decoded pool reads.
import { CONFIG } from './config';

export class ApiError extends Error {}

async function call<T>(base: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
        res = await fetch(base + path, {
            method: body === undefined ? 'GET' : 'POST',
            headers: body === undefined ? undefined : { 'content-type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    } catch {
        throw new ApiError(`Cannot reach ${base}. Is the service running?`);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError((data as { message?: string }).message ?? `${path} failed (${res.status})`);
    return data as T;
}

// ---- pool reads (verifier) ----

export type Option<T> = { Some: [T] } | { None: [] };
export const unwrap = <T,>(o: Option<T>): T | null => ('Some' in o ? o.Some[0] : null);

export type PoolView = {
    admin: string;
    tier_limits: string[];
    term: string;
    installment_period: string;
    interest_bps: string;
    default_after: string;
    total_shares: string;
    outstanding_principal: string;
    liquidity: string;
    pool_value: string;
    open_loans: string;
};

export type Loan = {
    principal: string;
    total_due: string;
    repaid: string;
    tier: string;
    start: string;
    installment_period: string;
    installments: string;
    nonce: string;
    defaulted: boolean;
};

export type LoanStatus = {
    loan: Loan;
    remaining: string;
    arrears: string;
    next_installment: string;
    next_deadline: string;
    to_next_installment: string;
    installments_passed: string;
    can_be_defaulted: boolean;
};

export type Position = { shares: string; value: string };

export const reads = {
    pool: () => call<PoolView>(CONFIG.verifierUrl, '/pool'),
    loan: (account: string) => call<Option<LoanStatus>>(CONFIG.verifierUrl, `/loan/${account}`).then(unwrap),
    position: (account: string) => call<Position>(CONFIG.verifierUrl, `/position/${account}`),
    schema: () => call<{ schema: string }>(CONFIG.verifierUrl, '/schema').then((r) => r.schema),
};

// ---- credit agency ----

export type X402Payment = { protocol: 'x402'; amountMicroCcd: string; transaction: string; payer: string; payTo: string };

export type ApplyResult = (
    | { approved: true; band: 'good' | 'fair'; tier: number; issueToken: string; expiresAt: string }
    | { approved: false; band: string; reason: string }
) & { payment?: X402Payment };

export const agency = {
    start: (account: string) => call<{ requestId: string; message: string }>(CONFIG.agencyUrl, '/apply/start', { account }),
    apply: (requestId: string, account: string, signature: unknown) =>
        call<ApplyResult>(CONFIG.agencyUrl, '/apply', { requestId, account, signature }),
    issue: (issueToken: string, holderDid: string) =>
        call<{ txHash: string; tier: number; proof: unknown; randomness: Record<string, string> }>(CONFIG.agencyUrl, '/issue', {
            issueToken,
            holderDid,
        }),
};

// ---- verifier ----

export type Challenge = { challenge: string; tier: number; statements: unknown[]; expiresAt: string };
export type Attested = {
    pool: { index: number; subindex: number };
    attestation: { borrower: string; tier: number; expiry: string; nonce: number };
    signature: string;
    expiresAt: string;
};

export const verifier = {
    challenge: (tier: number) => call<Challenge>(CONFIG.verifierUrl, '/challenge', { tier }),
    attest: (challenge: string, presentation: string) => call<Attested>(CONFIG.verifierUrl, '/attest', { challenge, presentation }),
    /** The platform buys the credit check from the agency over x402 (5 CCD); the borrower pays nothing. */
    creditCheck: (requestId: string, account: string, signature: unknown) =>
        call<ApplyResult>(CONFIG.verifierUrl, '/credit-check', { requestId, account, signature }),
    lenderChallenge: () => call<Omit<Challenge, 'tier'>>(CONFIG.verifierUrl, '/lender/challenge', {}),
    lenderVerify: (challenge: string, presentation: string) =>
        call<{ verified: true; account: string; minAge: number; verifiedAt: string }>(CONFIG.verifierUrl, '/lender/verify', {
            challenge,
            presentation,
        }),
};
