import { AccountAddress, CredentialStatus } from '@concordium/web-sdk';
import type { Chain, VerifiedCredential, VerifiedPresentation } from '../src/chain.ts';
import { ChallengeStore } from '../src/challenges.ts';
import type { ContractRef, Loan } from '../src/message.ts';
import { RecordStore } from '../src/records.ts';
import { Ed25519Signer } from '../src/signer.ts';
import type { Verifier } from '../src/attest.ts';

export const POOL: ContractRef = { index: 4321n, subindex: 0n };
export const REGISTRY: ContractRef = { index: 5000n, subindex: 0n };
export const BORROWER = AccountAddress.toBase58(AccountAddress.fromBuffer(new Uint8Array(32).fill(3).buffer));
export const HOLDER = 'aa'.repeat(32);

export class FakeChain implements Chain {
    presentation: VerifiedPresentation | Error = new Error('not set');
    loans = new Map<string, Loan | Error>();

    async verifyPresentation(_json: string): Promise<VerifiedPresentation> {
        if (this.presentation instanceof Error) throw this.presentation;
        return this.presentation;
    }

    async loanOf(_pool: ContractRef, borrower: string): Promise<Loan | null> {
        const l = this.loans.get(borrower);
        if (l instanceof Error) throw l;
        return l ?? null;
    }
}

export function makeVerifier(clock = { t: 1_000_000 }) {
    const chain = new FakeChain();
    const v: Verifier = {
        chain,
        signer: new Ed25519Signer(new Uint8Array(32).fill(7)),
        challenges: new ChallengeStore(300_000),
        records: new RecordStore(null),
        policy: { registry: REGISTRY, identityProviders: [0, 1], tierAttribute: 'tier', maxTier: 3, minAge: 18 },
        pool: POOL,
        attestationTtlMs: 300_000,
        now: () => clock.t,
    };
    return { v, chain, clock };
}

type ChallengeJSON = { challenge: string; statements: { idQualifier: { type: string }; statement: unknown[] }[] };

/** A presentation that honestly answers `c`. Tests then break one thing at a time. */
export function honestAnswer(c: ChallengeJSON): VerifiedPresentation & { credentials: VerifiedCredential[] } {
    const of = (t: string) => c.statements.find((s) => s.idQualifier.type === t)!.statement;
    return {
        challenge: c.challenge,
        credentials: [
            { kind: 'web3', registry: REGISTRY, holder: HOLDER, status: CredentialStatus.Active, statement: of('sci') },
            { kind: 'account', issuer: 1, account: BORROWER, status: CredentialStatus.Active, statement: of('cred') },
        ],
    };
}

export function loan(over: Partial<Loan> = {}): Loan {
    return {
        principal: 100_000_000n,
        totalDue: 105_000_000n,
        repaid: 0n,
        tier: 2,
        start: 2_000_000_000_000n,
        installmentPeriod: 21_600_000n,
        installments: 360,
        nonce: 1n,
        defaulted: false,
        ...over,
    };
}
