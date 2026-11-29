import { createPrivateKey, createPublicKey, sign, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';

// DER prefix for an ed25519 private key in PKCS#8, followed by the 32-byte seed.
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

export class Ed25519Signer {
    readonly #key: KeyObject;
    readonly publicKey: Buffer;

    constructor(seed: Uint8Array) {
        if (seed.length !== 32) throw new Error('ed25519 seed must be 32 bytes');
        this.#key = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]), format: 'der', type: 'pkcs8' });
        const spki = createPublicKey(this.#key).export({ format: 'der', type: 'spki' });
        this.publicKey = Buffer.from(spki.subarray(spki.length - 32));
    }

    get publicKeyHex(): string {
        return this.publicKey.toString('hex');
    }

    sign(message: Uint8Array): Buffer {
        return sign(null, message, this.#key);
    }
}

/** The key file holds the 32-byte seed as 64 hex characters. */
export function loadSigner(file: string): Ed25519Signer {
    const hex = readFileSync(file, 'utf8').trim();
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error(`${file}: expected 64 hex characters`);
    return new Ed25519Signer(Buffer.from(hex, 'hex'));
}
