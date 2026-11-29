// Creates the verifier's ed25519 key file (32-byte seed, hex, mode 600) and
// prints the public key to pass to the pool's `init` or `setVerifierKey`.
// Usage: node scripts/keygen.ts [path]   (default ./verifier.key)
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { Ed25519Signer } from '../src/signer.ts';

const file = process.argv[2] ?? './verifier.key';
if (existsSync(file)) {
    console.error(`${file} already exists; refusing to overwrite`);
    process.exit(1);
}
const seed = randomBytes(32);
writeFileSync(file, seed.toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
console.log(`wrote ${file}`);
console.log(`verifier public key: ${new Ed25519Signer(seed).publicKeyHex}`);
