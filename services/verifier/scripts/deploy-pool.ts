// Deploys the p2p-lending module (skipped if already on chain) and creates a pool,
// paid for and administered by Operator1 (keys/operator1.*).
// Writes contracts/p2p-lending/deployment.testnet.json. Refuses to run twice.
// Usage: node scripts/deploy-pool.ts
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
    AccountTransactionType,
    CcdAmount,
    ContractName,
    Energy,
    ModuleReference,
    serializeInitContractParameters,
    getEmbeddedModuleSchema,
} from '@concordium/web-sdk';
import { KEYS_DIR, checkAccountKey, loadAccount, send, testnetClient } from '../../agency/src/chain.ts';
import { loadSigner } from '../src/signer.ts';

const ROOT = new URL('../../../contracts/p2p-lending/', import.meta.url).pathname;
const WASM = `${ROOT}concordium-out/module.wasm.v1`;
const OUT = `${ROOT}deployment.testnet.json`;

if (existsSync(OUT)) {
    console.log(`pool already deployed: ${readFileSync(OUT, 'utf8').trim()}`);
    process.exit(0);
}

const POLICY = {
    tierLimitsCcd: [50, 100], // tier 1 = fair credit, tier 2 = good credit; poor credit gets no credential
    term: '90d',
    installmentPeriod: '6h', // 360 installments
    interestBps: 500, // 5% flat: borrow 100, pay back 105
    defaultAfter: '1d', // oldest unpaid installment this overdue -> loan can be marked defaulted
};

const client = testnetClient();
const operator = loadAccount('operator1');
await checkAccountKey(client, operator);
const verifierKey = loadSigner(`${KEYS_DIR}verifier.key`).publicKeyHex;

const source = readFileSync(WASM);
// The .v1 file is: version (u32 BE), length (u32 BE), wasm.
const versioned = { version: source.readUInt32BE(0) as 1, source: new Uint8Array(source.subarray(8)) };
// The module reference is the SHA-256 of the versioned module (the .v1 file as is).
const moduleRef = ModuleReference.fromHexString(createHash('sha256').update(source).digest('hex'));

const onChain = await client.getModuleSource(moduleRef).then(() => true, () => false);
let deployBlock: string | null = null;
if (onChain) {
    console.log(`module ${moduleRef.moduleRef} already on chain`);
} else {
    const o = await send(client, operator, AccountTransactionType.DeployModule, versioned);
    const s = o.summary as { type?: string; transactionType?: string; moduleDeployed?: unknown } | null;
    if (s?.type !== 'accountTransaction' || s.transactionType !== 'deployModule') {
        throw new Error(`module deploy failed: ${stringify(s)}`);
    }
    deployBlock = o.blockHash.toString();
    console.log(`module ${moduleRef.moduleRef} deployed`);
}

const schema = await getEmbeddedModuleSchema(versioned);
if (!schema) throw new Error('module has no embedded schema; build with --schema-embed');
const name = ContractName.fromString('p2p-lending');
const params = {
    verifier_key: verifierKey,
    tier_limits: POLICY.tierLimitsCcd.map((c) => String(BigInt(c) * 1_000_000n)),
    term: POLICY.term,
    installment_period: POLICY.installmentPeriod,
    interest_bps: POLICY.interestBps,
    default_after: POLICY.defaultAfter,
};
const param = serializeInitContractParameters(name, params, schema.buffer);

const o = await send(client, operator, AccountTransactionType.InitContract, {
    amount: CcdAmount.zero(),
    moduleRef,
    initName: name,
    param,
    maxContractExecutionEnergy: Energy.create(30_000),
});
const s = o.summary as { type?: string; transactionType?: string; contractInitialized?: { address: { index: bigint; subindex: bigint } } } | null;
if (s?.type !== 'accountTransaction' || s.transactionType !== 'initContract' || !s.contractInitialized) {
    throw new Error(`pool init failed: ${stringify(s)}`);
}
const address = s.contractInitialized.address;
const result = {
    network: 'Testnet',
    pool: { index: Number(address.index), subindex: Number(address.subindex) },
    module: moduleRef.moduleRef,
    admin: operator.address.address,
    verifierPublicKey: verifierKey,
    policy: POLICY,
    moduleBlock: deployBlock,
    initBlock: o.blockHash.toString(),
    createdAt: new Date().toISOString(),
};
writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
console.log(`pool created at ${address.index},${address.subindex}`);

function stringify(v: unknown): string {
    return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? String(x) : x));
}
