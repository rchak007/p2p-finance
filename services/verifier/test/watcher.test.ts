import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LoanRecord } from '../src/records.ts';
import { RecordStore } from '../src/records.ts';
import type { Reporter } from '../src/reporter.ts';
import { sweep, type DefaultReport } from '../src/watcher.ts';
import { BORROWER, FakeChain, HOLDER, POOL, loan } from './helpers.ts';

function record(over: Partial<LoanRecord> = {}): LoanRecord {
    return {
        nonce: '1',
        borrower: BORROWER,
        tier: 2,
        credential: { registry: { index: '5000', subindex: '0' }, holder: HOLDER },
        expiry: 1_000_000,
        status: 'pending',
        createdAt: 700_000,
        ...over,
    };
}

function setup(rec: LoanRecord) {
    const chain = new FakeChain();
    const records = new RecordStore(null);
    records.put(rec);
    const sent: DefaultReport[] = [];
    const reporter: Reporter & { fail: boolean } = {
        fail: false,
        async report(r) {
            if (this.fail) throw new Error('agency down');
            sent.push(r);
        },
    };
    const clock = { t: 900_000 };
    const run = () => sweep({ chain, records, reporter, pool: POOL, now: () => clock.t });
    return { chain, records, reporter, sent, clock, run };
}

test('used attestation becomes open, repaid loan is forgotten', async () => {
    const s = setup(record());
    s.chain.loans.set(BORROWER, loan({ nonce: 1n }));
    assert.equal((await s.run()).opened, 1);
    assert.equal(s.records.all()[0].status, 'open');

    s.chain.loans.delete(BORROWER); // repaid
    assert.equal((await s.run()).closed, 1);
    assert.equal(s.records.all().length, 0);
    assert.equal(s.sent.length, 0, 'repaid loans never reach the agency');
});

test('unused attestation is forgotten after expiry plus grace', async () => {
    const s = setup(record());
    assert.equal((await s.run()).expired, 0, 'still within validity');
    s.clock.t = 1_000_000 + 10 * 60_000 + 1;
    assert.equal((await s.run()).expired, 1);
    assert.equal(s.records.all().length, 0);
});

test('a different loan for the same borrower does not count as ours', async () => {
    const s = setup(record({ status: 'open' }));
    s.chain.loans.set(BORROWER, loan({ nonce: 99n, defaulted: true }));
    const r = await s.run();
    assert.equal(r.closed, 1);
    assert.equal(s.sent.length, 0);
});

test('defaulted loan is reported once, with the credential, then forgotten', async () => {
    const s = setup(record({ status: 'open' }));
    s.chain.loans.set(BORROWER, loan({ nonce: 1n, defaulted: true, repaid: 5_000_000n }));
    s.reporter.fail = true;
    assert.equal((await s.run()).errors, 1);
    assert.equal(s.records.all().length, 1, 'kept for retry');

    s.reporter.fail = false;
    assert.equal((await s.run()).reported, 1);
    assert.equal(s.records.all().length, 0);
    assert.equal(s.sent.length, 1);
    assert.deepEqual(
        { ...s.sent[0], reportedAt: undefined },
        {
            type: 'p2pfinance.default.v1',
            pool: { index: '4321', subindex: '0' },
            borrower: BORROWER,
            nonce: '1',
            tier: 2,
            credential: { registry: { index: '5000', subindex: '0' }, holder: HOLDER },
            principalMicroCcd: '100000000',
            remainingMicroCcd: '100000000',
            loanStart: new Date(2_000_000_000_000).toISOString(),
            reportedAt: undefined,
        },
    );
    await s.run();
    assert.equal(s.sent.length, 1, 'not reported twice');
});

test('chain errors leave records untouched', async () => {
    const s = setup(record({ status: 'open' }));
    s.chain.loans.set(BORROWER, new Error('node unavailable'));
    assert.equal((await s.run()).errors, 1);
    assert.equal(s.records.all().length, 1);
});

test('records survive a restart', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'verifier-')), 'records.json');
    new RecordStore(file).put(record());
    assert.deepEqual(new RecordStore(file).all(), [record()]);
    assert.ok(readFileSync(file, 'utf8').includes(HOLDER));
});

test('keeper marks a watched loan defaulted one day after a missed installment', async () => {
    const H = 3_600_000;
    const s = setup(record({ status: 'open' }));
    const start = 2_000_000_000_000;
    s.chain.loans.set(BORROWER, loan({ nonce: 1n, start: BigInt(start) }));
    const marked: string[] = [];
    const keeper = { defaultAfterMs: 24 * H, async markDefault(_p: unknown, b: string) { marked.push(b); } };
    const run = () => sweep({ chain: s.chain, records: s.records, reporter: s.reporter, pool: POOL, now: () => s.clock.t, keeper });

    s.clock.t = start + 29 * H; // installment 1 due at 6h, so default from 30h
    assert.equal((await run()).marked, 0);
    s.clock.t = start + 30 * H;
    assert.equal((await run()).marked, 1);
    assert.deepEqual(marked, [BORROWER]);

    // Caught up on installments 1..4 (1_166_666): next deadline is 30h, default from 54h.
    s.chain.loans.set(BORROWER, loan({ nonce: 1n, start: BigInt(start), repaid: 1_166_666n }));
    assert.equal((await run()).marked, 0);
    s.clock.t = start + 54 * H;
    assert.equal((await run()).marked, 1);
});
