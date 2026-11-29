import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * The verifier's private link from an attestation nonce to the tier credential
 * behind it. This is the only place that link exists. A record lives while the
 * attestation is unused or its loan is open, and is deleted when the loan is
 * repaid, when the attestation expires unused, or once a default is reported.
 */
export type LoanRecord = {
    nonce: string; // u64, decimal
    borrower: string; // base58 account address
    tier: number;
    credential: { registry: { index: string; subindex: string }; holder: string };
    /** Attestation expiry, ms. */
    expiry: number;
    status: 'pending' | 'open';
    createdAt: number;
};

export class RecordStore {
    readonly #file: string | null;
    readonly #items = new Map<string, LoanRecord>();

    /** `file` null keeps records in memory only (tests). */
    constructor(file: string | null) {
        this.#file = file;
        if (file) {
            try {
                for (const r of JSON.parse(readFileSync(file, 'utf8')) as LoanRecord[]) this.#items.set(r.nonce, r);
            } catch (e) {
                if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
            }
        }
    }

    has(nonce: string): boolean {
        return this.#items.has(nonce);
    }

    all(): LoanRecord[] {
        return [...this.#items.values()];
    }

    put(r: LoanRecord): void {
        this.#items.set(r.nonce, r);
        this.#save();
    }

    delete(nonce: string): void {
        if (this.#items.delete(nonce)) this.#save();
    }

    #save(): void {
        if (!this.#file) return;
        mkdirSync(dirname(this.#file), { recursive: true });
        const tmp = `${this.#file}.tmp`;
        writeFileSync(tmp, JSON.stringify(this.all(), null, 1), { mode: 0o600 });
        renameSync(tmp, this.#file);
    }
}
