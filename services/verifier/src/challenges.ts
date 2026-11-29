import { randomBytes } from 'node:crypto';
import type { CredentialStatements } from '@concordium/web-sdk';

export type Challenge = {
    /** 32 random bytes, hex. Becomes the presentation context. */
    id: string;
    tier: number;
    /** Exactly what was asked for. The proof must match these. */
    statements: CredentialStatements;
    expiresAt: number;
};

/** In-memory, single-use challenges. Lost on restart, which only means a borrower asks again. */
export class ChallengeStore {
    readonly #items = new Map<string, Challenge>();
    readonly #ttlMs: number;
    readonly #max: number;

    constructor(ttlMs: number, max = 10_000) {
        this.#ttlMs = ttlMs;
        this.#max = max;
    }

    issue(tier: number, statements: CredentialStatements, now: number): Challenge {
        this.sweep(now);
        if (this.#items.size >= this.#max) throw new Error('too many open challenges');
        const c = { id: randomBytes(32).toString('hex'), tier, statements, expiresAt: now + this.#ttlMs };
        this.#items.set(c.id, c);
        return c;
    }

    /** Returns the challenge and removes it, so it can be answered once. */
    take(id: string, now: number): Challenge | undefined {
        const c = this.#items.get(id);
        if (!c) return undefined;
        this.#items.delete(id);
        return c.expiresAt > now ? c : undefined;
    }

    sweep(now: number): void {
        for (const [id, c] of this.#items) if (c.expiresAt <= now) this.#items.delete(id);
    }

    get size(): number {
        return this.#items.size;
    }
}
