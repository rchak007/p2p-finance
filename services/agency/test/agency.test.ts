import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HttpError, apply, handleDefault, issue, startApplication, type Agency, type AgencyChain } from '../src/agency.ts';
import { Bureau, decide } from '../src/bureau.ts';
import { JsonStore } from '../src/store.ts';

const GOOD = '4Dg298sboyhgyXKcjMEb6HWhG5CHdFhrVFy3e2dAkbsAREAyu9';
const FAIR = '39jp8q7Fy9fPMtGkKmK89CHZNC2mVxC3UczMcChNbfiRkPqXAW';
const POOR = '42q3JgovhWPA5QNbgxEAzwwQz3uajQaXP5WqgqXKmuyWvhnLBg';
const NOBODY = '4762fPMtqNVCikFzgXsWNERkSQYXWqi9FvbwGnoLg2hJH6qorG';
const HOLDER = 'ab'.repeat(32);

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const VERIFIER_PK = Buffer.from(publicKey.export({ format: 'der', type: 'spki' })).subarray(12).toString('hex');

class FakeChain implements AgencyChain {
    goodSignature = 'signed-by-owner';
    loans = new Map<string, { nonce: bigint; defaulted: boolean; remaining: bigint }>();
    revoked: string[] = [];
    async verifyAccountSignature(_a: string, _m: string, s: unknown) {
        return s === this.goodSignature;
    }
    async loanOf(_p: unknown, account: string) {
        return this.loans.get(account) ?? null;
    }
    async revoke(holder: string) {
        this.revoked.push(holder);
        return 'revoke-tx';
    }
}

function setup() {
    const dir = mkdtempSync(join(tmpdir(), 'agency-'));
    const chain = new FakeChain();
    const issued: { did: string; tier: number }[] = [];
    let now = 1_000_000;
    const bureau = new Bureau(join(dir, 'bureau.json'));
    bureau.set(GOOD, { label: 'B1', score: 780, defaults: [] });
    bureau.set(FAIR, { label: 'B2', score: 650, defaults: [] });
    bureau.set(POOR, { label: 'B3', score: 540, defaults: [] });
    const a: Agency = {
        chain,
        issuer: {
            async issue(did, tier) {
                issued.push({ did, tier });
                return { txHash: 'issue-tx', proof: { p: 1 }, randomness: { tier: 'r' } };
            },
        },
        bureau,
        credentials: new JsonStore(join(dir, 'credentials.json'), {}),
        reports: new JsonStore(join(dir, 'reports.json'), {}),
        collectionsFile: join(dir, 'collections.jsonl'),
        registry: { index: 13227n, subindex: 0n },
        network: 'testnet',
        verifierPublicKey: VERIFIER_PK,
        pools: ['13259,0'],
        challengeTtlMs: 60_000,
        tokenTtlMs: 60_000,
        now: () => now,
        challenges: new Map(),
        tokens: new Map(),
    };
    return { a, chain, issued, dir, tick: (ms: number) => (now += ms) };
}

async function applyAs(a: Agency, account: string, signature = 'signed-by-owner') {
    const { requestId, message } = startApplication(a, { account });
    assert.match(message, new RegExp(account));
    return apply(a, { requestId, account, signature });
}

async function rejects(p: Promise<unknown>, code: string) {
    await assert.rejects(p, (e) => e instanceof HttpError && e.code === code);
}

test('score bands: good → tier 2, fair → tier 1, poor and unknown → no', () => {
    assert.deepEqual(decide({ label: '', score: 700, defaults: [] }), { approved: true, band: 'good', tier: 2 });
    assert.deepEqual(decide({ label: '', score: 620, defaults: [] }), { approved: true, band: 'fair', tier: 1 });
    assert.equal(decide({ label: '', score: 619, defaults: [] }).approved, false);
    assert.equal(decide(undefined).approved, false);
    const d = decide({ label: '', score: 800, defaults: [{ pool: '1,0', nonce: '1', remainingMicroCcd: '1', at: '' }] });
    assert.equal(d.approved, false, 'a default on file blocks credit');
});

test('apply: approved, fair, declined, no file', async () => {
    const { a } = setup();
    const good = await applyAs(a, GOOD);
    assert.equal(good.approved, true);
    assert.equal(good.approved && good.tier, 2);
    const fair = await applyAs(a, FAIR);
    assert.equal(fair.approved && fair.tier, 1);
    assert.deepEqual(await applyAs(a, POOR), { approved: false, band: 'poor', reason: 'Credit score below the lending threshold.' });
    assert.equal((await applyAs(a, NOBODY)).approved, false);
});

test('apply: the account owner must sign, once, before expiry', async () => {
    const { a, tick } = setup();
    await rejects(applyAs(a, GOOD, 'someone else'), 'bad_signature');

    const { requestId } = startApplication(a, { account: GOOD });
    await rejects(apply(a, { requestId, account: FAIR, signature: 'signed-by-owner' }), 'wrong_account');
    await rejects(apply(a, { requestId, account: GOOD, signature: 'signed-by-owner' }), 'unknown_request');

    const s = startApplication(a, { account: GOOD });
    tick(61_000);
    await rejects(apply(a, { requestId: s.requestId, account: GOOD, signature: 'signed-by-owner' }), 'unknown_request');
    assert.throws(() => startApplication(a, { account: 'not an account' }), HttpError);
});

test('issue: single-use token, holder DID checked, credential recorded', async () => {
    const { a, issued } = setup();
    const r = await applyAs(a, GOOD);
    assert.ok(r.approved);
    await rejects(issue(a, { issueToken: r.issueToken, holderDid: `did:ccd:mainnet:pkc:${HOLDER}` }), 'bad_holder');

    const r2 = await applyAs(a, GOOD);
    assert.ok(r2.approved);
    const out = await issue(a, { issueToken: r2.issueToken, holderDid: `did:ccd:testnet:pkc:${HOLDER}` });
    assert.deepEqual(out, { txHash: 'issue-tx', tier: 2, proof: { p: 1 }, randomness: { tier: 'r' } });
    assert.deepEqual(issued, [{ did: `did:ccd:testnet:pkc:${HOLDER}`, tier: 2 }]);
    assert.equal(a.credentials.read()[HOLDER]?.account, GOOD);
    await rejects(issue(a, { issueToken: r2.issueToken, holderDid: `did:ccd:testnet:pkc:${HOLDER}` }), 'unknown_token');
});

function report(over: Record<string, unknown> = {}) {
    const body = Buffer.from(
        JSON.stringify({
            type: 'p2pfinance.default.v1',
            pool: { index: '13259', subindex: '0' },
            borrower: GOOD,
            nonce: '77',
            tier: 2,
            credential: { registry: { index: '13227', subindex: '0' }, holder: HOLDER },
            remainingMicroCcd: '105000000',
            ...over,
        }),
    );
    const headers = { 'x-verifier-key': VERIFIER_PK, 'x-verifier-signature': sign(null, body, privateKey).toString('hex') };
    return { body, headers };
}

test('default report: revoke, credit mark, collections, once', async () => {
    const { a, chain, dir } = setup();
    const r = await applyAs(a, GOOD);
    assert.ok(r.approved);
    await issue(a, { issueToken: r.issueToken, holderDid: `did:ccd:testnet:pkc:${HOLDER}` });
    chain.loans.set(GOOD, { nonce: 77n, defaulted: true, remaining: 100_000_000n });

    const { body, headers } = report();
    assert.deepEqual(await handleDefault(a, body, headers), { status: 'handled', revokeTx: 'revoke-tx', referredToCollections: true });
    assert.deepEqual(chain.revoked, [HOLDER]);
    assert.equal(a.credentials.read()[HOLDER]?.revoked?.txHash, 'revoke-tx');
    assert.equal(a.bureau.get(GOOD)?.score, 580);
    const referral = JSON.parse(readFileSync(join(dir, 'collections.jsonl'), 'utf8').trim());
    assert.equal(referral.amountMicroCcd, '100000000');

    assert.deepEqual(await handleDefault(a, body, headers), { status: 'already_handled' });
    assert.equal(chain.revoked.length, 1);
    // And the borrower is now declined.
    assert.deepEqual(await applyAs(a, GOOD), { approved: false, band: 'poor', reason: 'A loan default is on file.' });
});

test('default report: rejected unless signed by our verifier and defaulted on-chain', async () => {
    const { a, chain } = setup();
    const { body, headers } = report();
    await rejects(handleDefault(a, body, { ...headers, 'x-verifier-key': 'cd'.repeat(32) }), 'unknown_verifier');
    await rejects(handleDefault(a, Buffer.from(body.toString().replace('77', '78')), headers), 'bad_signature');
    await rejects(handleDefault(a, body, headers), 'not_defaulted');
    chain.loans.set(GOOD, { nonce: 77n, defaulted: false, remaining: 1n });
    await rejects(handleDefault(a, body, headers), 'not_defaulted');
    chain.loans.set(GOOD, { nonce: 76n, defaulted: true, remaining: 1n });
    await rejects(handleDefault(a, body, headers), 'not_defaulted');

    const other = report({ pool: { index: '1', subindex: '0' } });
    await rejects(handleDefault(a, other.body, other.headers), 'unknown_pool');
    const foreign = report({ credential: { registry: { index: '1', subindex: '0' }, holder: HOLDER } });
    await rejects(handleDefault(a, foreign.body, foreign.headers), 'not_our_credential');
    assert.equal(chain.revoked.length, 0);
});
