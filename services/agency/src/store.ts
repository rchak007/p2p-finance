// A small JSON file store: read whole, write whole, atomic rename, mode 600.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export class JsonStore<T> {
    readonly #file: string;
    readonly #empty: T;

    constructor(file: string, empty: T) {
        this.#file = file;
        this.#empty = empty;
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    }

    read(): T {
        if (!existsSync(this.#file)) return structuredClone(this.#empty);
        return JSON.parse(readFileSync(this.#file, 'utf8')) as T;
    }

    update(f: (v: T) => T): void {
        const next = f(this.read());
        const tmp = `${this.#file}.tmp`;
        writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
        renameSync(tmp, this.#file);
    }
}

export function appendJsonl(file: string, value: unknown): void {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    appendFileSync(file, JSON.stringify(value) + '\n', { mode: 0o600 });
}
