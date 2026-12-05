// Runs the credit agency HTTP service. Needs Concordium's web3id-issuer running
// (see README) for issuance.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Bureau } from './bureau.ts';
import { checkAccountKey, loadAccount, testnetClient } from './chain.ts';
import { GrpcAgencyChain, HttpIssuer } from './live.ts';
import { Paywall } from './paywall.ts';
import { makeServer } from './server.ts';
import { JsonStore } from './store.ts';
import type { Agency } from './agency.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = process.env;
const need = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`${k} must be set (see .env.example)`);
    return v;
};

const registryFile = JSON.parse(readFileSync(new URL('../registry.json', import.meta.url), 'utf8'));
const registry = { index: BigInt(registryFile.registry.index), subindex: BigInt(registryFile.registry.subindex) };
const BASE = 'https://raw.githubusercontent.com/rchak007/p2p-finance/main/credentials';
const dataDir = env.DATA_DIR ?? './data';

const client = testnetClient();
const issuerAccount = loadAccount('agency1');
await checkAccountKey(client, issuerAccount);

const agency: Agency = {
    chain: new GrpcAgencyChain(client, registry, issuerAccount),
    issuer: new HttpIssuer(env.ISSUER_URL ?? 'http://127.0.0.1:8090', `${BASE}/tier-credential-metadata.json`),
    bureau: new Bureau(join(dataDir, 'bureau.json')),
    credentials: new JsonStore(join(dataDir, 'credentials.json'), {}),
    reports: new JsonStore(join(dataDir, 'reports.json'), {}),
    collectionsFile: join(dataDir, 'collections.jsonl'),
    registry,
    network: 'testnet',
    verifierPublicKey: need('VERIFIER_PUBLIC_KEY'),
    pools: need('POOLS').split(/\s+/).filter(Boolean),
    challengeTtlMs: 5 * 60_000,
    tokenTtlMs: 10 * 60_000,
    now: Date.now,
    challenges: new Map(),
    tokens: new Map(),
};

const port = Number(env.PORT ?? 8788);
// x402: credit checks cost 5 CCD, paid to the agency. Off when no facilitator is configured.
const paywall = env.FACILITATOR_URL
    ? await Paywall.create(env.FACILITATOR_URL, issuerAccount.address.address, `${env.PUBLIC_URL ?? 'http://localhost:' + port}/apply`)
    : undefined;
console.log(paywall ? `x402 paywall on /apply via ${env.FACILITATOR_URL}` : 'x402 paywall off (no FACILITATOR_URL)');
makeServer(
    agency,
    {
        registry: { index: Number(registry.index), subindex: Number(registry.subindex) },
        issuerAccount: issuerAccount.address.address,
        credentialType: 'P2PFinanceTierCredential',
        credentialSchemaUrl: `${BASE}/tier-credential-schema.json`,
        credentialMetadataUrl: `${BASE}/tier-credential-metadata.json`,
        tiers: [
            { tier: 2, band: 'good' },
            { tier: 1, band: 'fair' },
        ],
    },
    env.CORS_ORIGIN ?? '*',
    new URL('../../agent-cards/agency.json', import.meta.url).pathname,
    paywall,
).listen(port, () => console.log(`credit agency listening on :${port}, registry ${registry.index},${registry.subindex}`));
