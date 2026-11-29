import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Ed25519Signer } from './signer.ts';
import type { DefaultReport } from './watcher.ts';

export interface Reporter {
    report(r: DefaultReport): Promise<void>;
}

/**
 * Sends a default report to the credit agency. The body is signed with the
 * verifier key (header `X-Verifier-Signature`, ed25519 over the exact body
 * bytes), so the agency can check who sent it. Each report names a pool and
 * nonce, so the agency can also confirm the `Defaulted` event on-chain.
 */
export class HttpReporter implements Reporter {
    readonly #url: string;
    readonly #signer: Ed25519Signer;

    constructor(url: string, signer: Ed25519Signer) {
        this.#url = url;
        this.#signer = signer;
    }

    async report(r: DefaultReport): Promise<void> {
        const body = JSON.stringify(r);
        const res = await fetch(this.#url, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-verifier-key': this.#signer.publicKeyHex,
                'x-verifier-signature': this.#signer.sign(Buffer.from(body)).toString('hex'),
            },
            body,
            signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`agency answered ${res.status}`);
    }
}

/** No agency endpoint configured: write reports to a local JSONL outbox. */
export class FileReporter implements Reporter {
    readonly #file: string;
    readonly #signer: Ed25519Signer;

    constructor(file: string, signer: Ed25519Signer) {
        this.#file = file;
        this.#signer = signer;
    }

    async report(r: DefaultReport): Promise<void> {
        const body = JSON.stringify(r);
        mkdirSync(dirname(this.#file), { recursive: true });
        const line = JSON.stringify({ report: r, signature: this.#signer.sign(Buffer.from(body)).toString('hex') });
        appendFileSync(this.#file, line + '\n', { mode: 0o600 });
    }
}
