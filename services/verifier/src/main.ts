import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GrpcChain } from './chain.ts';
import { ChallengeStore } from './challenges.ts';
import { loadConfig } from './config.ts';
import { RecordStore } from './records.ts';
import { FileReporter, HttpReporter } from './reporter.ts';
import { CreditCheckBuyer } from './creditcheck.ts';
import { makeServer } from './server.ts';
import { loadSigner } from './signer.ts';
import { sweep } from './watcher.ts';
import { GrpcKeeper } from './keeper.ts';
import { GrpcPoolReader } from './reader.ts';
import type { Verifier } from './attest.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = loadConfig();
const signer = loadSigner(config.keyFile);
const chain = new GrpcChain(config.grpcHost, config.grpcPort, config.network);
const records = new RecordStore(join(config.dataDir, 'records.json'));
const reporter = config.agencyReportUrl
    ? new HttpReporter(config.agencyReportUrl, signer)
    : new FileReporter(join(config.dataDir, 'reports.jsonl'), signer);

const keeper = config.keeperAccount ? new GrpcKeeper(config.keeperAccount, config.defaultAfterMs) : undefined;
if (keeper) console.log(`keeper: ${config.keeperAccount} marks defaults ${config.defaultAfterMs / 3_600_000}h after a missed installment`);

await chain.checkBorrowMessage(config.pool);
console.log(`pool ${config.pool.index},${config.pool.subindex}: borrowMessage matches`);

const verifier: Verifier = {
    chain,
    signer,
    challenges: new ChallengeStore(config.challengeTtlMs),
    records,
    policy: {
        registry: config.registry,
        identityProviders: config.identityProviders,
        tierAttribute: config.tierAttribute,
        maxTier: config.maxTier,
        minAge: config.minAge,
    },
    pool: config.pool,
    attestationTtlMs: config.attestationTtlMs,
    now: Date.now,
};

let sweeping = false;
setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
        const r = await sweep({ chain, records, reporter, pool: config.pool, now: Date.now, keeper });
        if (r.opened + r.closed + r.expired + r.marked + r.reported + r.errors > 0) console.log('sweep', r);
    } finally {
        sweeping = false;
    }
}, config.watchIntervalMs);

const buyer = config.agencyUrl
    ? new CreditCheckBuyer({ agencyUrl: config.agencyUrl, payerAccount: config.creditCheckPayer, payTo: config.agencyPayTo, maxPriceMicro: config.creditCheckMaxMicro })
    : undefined;
console.log(buyer ? `x402: buys credit checks from ${config.agencyUrl} as ${buyer.payer}` : 'x402 credit checks off (no AGENCY_URL)');
makeServer(verifier, config.corsOrigin, await GrpcPoolReader.create(chain.client, config.pool), new URL('../../agent-cards/verifier.json', import.meta.url).pathname, buyer).listen(config.port, () => {
    console.log(`verifier listening on :${config.port}, key ${signer.publicKeyHex}`);
});
