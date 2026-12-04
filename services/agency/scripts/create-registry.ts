// Creates the agency's CIS-4 tier credential registry on testnet, from Concordium's
// standard credential-registry module (already deployed, so nothing to compile).
// Agency1 pays and becomes the issuer. The issuer key comes from keys/agency1-issuer.json.
// Writes the new address to services/agency/registry.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
    AccountTransactionType,
    CcdAmount,
    ContractName,
    Energy,
    ModuleReference,
    getEmbeddedModuleSchema,
    serializeInitContractParameters,
} from '@concordium/web-sdk';
import { KEYS_DIR, checkAccountKey, loadAccount, send, testnetClient } from '../src/chain.ts';

export const CREDENTIAL_REGISTRY_MODULE = '9630530e200d01cbf15890eb322e513755df1ba88bc5efac1cbead8002d24857';
const BASE = 'https://raw.githubusercontent.com/rchak007/p2p-finance/main/credentials';
const OUT = new URL('../registry.json', import.meta.url).pathname;

if (existsSync(OUT)) {
    console.log(`registry already created: ${readFileSync(OUT, 'utf8').trim()}`);
    process.exit(0);
}

const client = testnetClient();
const agency = loadAccount('agency1');
await checkAccountKey(client, agency);
const issuer = JSON.parse(readFileSync(`${KEYS_DIR}agency1-issuer.json`, 'utf8')) as { verifyKey: string };

for (const f of ['issuer-metadata.json', 'tier-credential-schema.json']) {
    const r = await fetch(`${BASE}/${f}`);
    if (!r.ok) throw new Error(`${BASE}/${f} is not reachable (${r.status}); push credentials/ first`);
}

const moduleRef = ModuleReference.fromHexString(CREDENTIAL_REGISTRY_MODULE);
const schema = await getEmbeddedModuleSchema(await client.getModuleSource(moduleRef));
if (!schema) throw new Error('module has no embedded schema');

const params = {
    issuer_metadata: { url: `${BASE}/issuer-metadata.json`, hash: { None: [] } },
    credential_type: { credential_type: 'P2PFinanceTierCredential' },
    schema: { schema_ref: { url: `${BASE}/tier-credential-schema.json`, hash: { None: [] } } },
    issuer_account: { None: [] }, // the sender, Agency1
    issuer_key: issuer.verifyKey,
    revocation_keys: [],
};
const param = serializeInitContractParameters(ContractName.fromString('credential_registry'), params, schema.buffer);

const outcome = await send(client, agency, AccountTransactionType.InitContract, {
    amount: CcdAmount.zero(),
    moduleRef,
    initName: ContractName.fromString('credential_registry'),
    param,
    maxContractExecutionEnergy: Energy.create(30_000),
});

// Narrowed by hand: the summary union is wide and only this shape is a success.
const s = outcome.summary as { type?: string; transactionType?: string; contractInitialized?: { address: { index: bigint; subindex: bigint } } } | null;
if (s?.type !== 'accountTransaction' || s.transactionType !== 'initContract' || !s.contractInitialized) {
    throw new Error(`registry init failed: ${JSON.stringify(s, (_k, v) => (typeof v === 'bigint' ? String(v) : v))}`);
}
const address = s.contractInitialized.address;
const result = {
    network: 'Testnet',
    registry: { index: Number(address.index), subindex: Number(address.subindex) },
    issuerAccount: agency.address.address,
    issuerPublicKey: issuer.verifyKey,
    module: CREDENTIAL_REGISTRY_MODULE,
    transaction: outcome.blockHash.toString(),
    createdAt: new Date().toISOString(),
};
writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
console.log(`registry created at ${address.index},${address.subindex}`);
