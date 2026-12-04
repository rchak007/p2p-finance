// The mock credit bureau. A real agency would pull a bureau report after KYC;
// here each demo account has a file with a score, and the agency turns the
// score into a tier band. The score itself never leaves the agency.
import { JsonStore } from './store.ts';

export type Band = 'good' | 'fair' | 'poor' | 'no_file';

export type DefaultMark = { pool: string; nonce: string; remainingMicroCcd: string; at: string };

export type CreditFile = {
    label: string;
    score: number;
    defaults: DefaultMark[];
};

export type Decision =
    | { approved: true; band: 'good' | 'fair'; tier: 1 | 2 }
    | { approved: false; band: 'poor' | 'no_file'; reason: string };

export const GOOD_FROM = 700;
export const FAIR_FROM = 620;
/** Points taken off a score for a reported default. */
export const DEFAULT_PENALTY = 200;

export function decide(file: CreditFile | undefined): Decision {
    if (!file) return { approved: false, band: 'no_file', reason: 'No credit file for this account.' };
    if (file.defaults.length > 0) {
        return { approved: false, band: 'poor', reason: 'A loan default is on file.' };
    }
    if (file.score >= GOOD_FROM) return { approved: true, band: 'good', tier: 2 };
    if (file.score >= FAIR_FROM) return { approved: true, band: 'fair', tier: 1 };
    return { approved: false, band: 'poor', reason: 'Credit score below the lending threshold.' };
}

export class Bureau {
    readonly #store: JsonStore<Record<string, CreditFile>>;

    constructor(file: string) {
        this.#store = new JsonStore(file, {});
    }

    get(account: string): CreditFile | undefined {
        return this.#store.read()[account];
    }

    set(account: string, file: CreditFile): void {
        this.#store.update((all) => ({ ...all, [account]: file }));
    }

    recordDefault(account: string, mark: DefaultMark): CreditFile {
        let out!: CreditFile;
        this.#store.update((all) => {
            const prev = all[account] ?? { label: 'unknown', score: 0, defaults: [] };
            if (prev.defaults.some((d) => d.pool === mark.pool && d.nonce === mark.nonce)) {
                out = prev;
                return all;
            }
            out = { ...prev, score: Math.max(300, prev.score - DEFAULT_PENALTY), defaults: [...prev.defaults, mark] };
            return { ...all, [account]: out };
        });
        return out;
    }
}
