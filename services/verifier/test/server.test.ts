import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { makeServer } from '../src/server.ts';
import { BORROWER, honestAnswer, makeVerifier } from './helpers.ts';

test('HTTP: info, challenge, attest, errors', async (t) => {
    const { v, chain } = makeVerifier();
    const server = makeServer(v, '*').listen(0);
    t.after(() => server.close());
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (path: string, body: unknown) =>
        fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

    const info = await (await fetch(base + '/info')).json();
    assert.equal(info.verifierPublicKey, v.signer.publicKeyHex);
    assert.deepEqual(info.pool, { index: 4321, subindex: 0 });

    const bad = await post('/challenge', { tier: 9 });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error, 'bad_tier');

    const c = await (await post('/challenge', { tier: 2 })).json();
    chain.presentation = honestAnswer(c);
    const ok = await post('/attest', { challenge: c.challenge, presentation: '{}' });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).attestation.borrower, BORROWER);

    const replay = await post('/attest', { challenge: c.challenge, presentation: '{}' });
    assert.equal((await replay.json()).error, 'unknown_challenge');

    const notJson = await fetch(base + '/attest', { method: 'POST', body: 'nope' });
    assert.equal((await notJson.json()).error, 'bad_json');

    const huge = await post('/attest', { presentation: 'x'.repeat(600 * 1024) });
    assert.equal(huge.status, 413);

    assert.equal((await fetch(base + '/nope')).status, 404);
});
