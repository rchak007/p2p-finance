// Prepares the two key files Concordium's web3id-issuer reads, from keys/agency1.*:
//   keys/agency1.wallet.json  account keys in the browser-wallet export format (signs transactions)
//   keys/agency1-issuer.json  a NEW ed25519 key that signs credential commitments
// The issuer key is separate from the account key on purpose: it is the key wallets
// and verifiers trust for credentials, and it can be rotated in the registry.
// Never prints private keys. Refuses to overwrite.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { AccountAddress } from '@concordium/web-sdk';
import { KEYS_DIR, checkAccountKey, ed25519Public, loadAccount, testnetClient } from '../src/chain.ts';

const acc = loadAccount('agency1');
await checkAccountKey(testnetClient(), acc);

const write = (file: string, value: unknown) => {
    const path = KEYS_DIR + file;
    if (existsSync(path)) {
        console.log(`keys/${file} exists, left as is`);
        return;
    }
    writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    console.log(`wrote keys/${file}`);
};

write('agency1.wallet.json', {
    type: 'concordium-browser-wallet-account',
    v: 0,
    value: {
        address: AccountAddress.toBase58(acc.address),
        accountKeys: {
            threshold: 1,
            keys: { '0': { threshold: 1, keys: { '0': { signKey: acc.privateKey, verifyKey: acc.publicKey } } } },
        },
    },
});

const issuerSeed = randomBytes(32).toString('hex');
write('agency1-issuer.json', { signKey: issuerSeed, verifyKey: ed25519Public(issuerSeed) });
