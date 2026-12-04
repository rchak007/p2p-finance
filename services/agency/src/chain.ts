// Minimal transaction helpers: load an account key, send, wait for finalization.
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
    AccountAddress,
    AccountTransactionType,
    TransactionExpiry,
    buildBasicAccountSigner,
    signTransaction,
    type AccountTransactionInput,
    type BlockItemSummaryInBlock,
    type ConcordiumGRPCClient,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';

export const KEYS_DIR = new URL('../../../keys/', import.meta.url).pathname;

export function testnetClient(): ConcordiumGRPCClient {
    return new ConcordiumGRPCNodeClient(
        process.env.GRPC_HOST ?? 'grpc.testnet.concordium.com',
        Number(process.env.GRPC_PORT ?? 20000),
        credentials.createSsl(),
        { timeout: 30_000 },
    );
}

export type Account = { name: string; address: AccountAddress.Type; privateKey: string; publicKey: string };

/** Reads keys/<name>.key (ed25519 seed, hex) and keys/<name>.address. Never logs the key. */
export function loadAccount(name: string): Account {
    const privateKey = readFileSync(`${KEYS_DIR}${name}.key`, 'utf8').trim();
    if (!/^[0-9a-f]{64}$/i.test(privateKey)) throw new Error(`keys/${name}.key: expected 64 hex characters`);
    const address = AccountAddress.fromBase58(readFileSync(`${KEYS_DIR}${name}.address`, 'utf8').trim());
    return { name, address, privateKey, publicKey: ed25519Public(privateKey) };
}

export function ed25519Public(seedHex: string): string {
    const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(seedHex, 'hex')]);
    const spki = createPublicKey(createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).export({ format: 'der', type: 'spki' });
    return Buffer.from(spki.subarray(spki.length - 32)).toString('hex');
}

/** Checks that key 0:0 of the on-chain account is this key, and that one signature suffices. */
export async function checkAccountKey(client: ConcordiumGRPCClient, acc: Account): Promise<void> {
    const info = await client.getAccountInfo(acc.address);
    const cred = info.accountCredentials[0]?.value.contents;
    const key = cred?.credentialPublicKeys.keys[0]?.verifyKey;
    if (key !== acc.publicKey || cred.credentialPublicKeys.threshold !== 1 || info.accountThreshold !== 1) {
        throw new Error(`${acc.name}: key file does not control ${AccountAddress.toBase58(acc.address)} with a single signature`);
    }
}

export async function send(
    client: ConcordiumGRPCClient,
    acc: Account,
    type: AccountTransactionType,
    payload: AccountTransactionInput,
): Promise<BlockItemSummaryInBlock> {
    const { nonce } = await client.getNextAccountNonce(acc.address);
    const tx = { type, header: { sender: acc.address, nonce, expiry: TransactionExpiry.futureMinutes(10) }, payload };
    const signature = await signTransaction(tx, buildBasicAccountSigner(acc.privateKey));
    const hash = await client.sendAccountTransaction(tx, signature);
    const outcome = await client.waitForTransactionFinalization(hash, 120_000);
    return outcome;
}
