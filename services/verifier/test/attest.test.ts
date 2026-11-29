import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { test } from 'node:test';
import { AccountAddress, CredentialStatus } from '@concordium/web-sdk';
import { attest, issueChallenge, HttpError } from '../src/attest.ts';
import { borrowMessage } from '../src/message.ts';
import { BORROWER, HOLDER, POOL, REGISTRY, honestAnswer, makeVerifier } from './helpers.ts';

async function rejects(p: Promise<unknown>, code: string) {
    await assert.rejects(p, (e: unknown) => e instanceof HttpError && e.code === code);
}

test('challenge asks for tier >= N from our registry and age >= 18 from accepted IdPs', () => {
    const { v } = makeVerifier();
    const c = issueChallenge(v, 2);
    assert.match(c.challenge, /^[0-9a-f]{64}$/);
    assert.deepEqual(c.statements, [
        {
            idQualifier: { type: 'sci', issuers: [{ index: 5000, subindex: 0 }] },
            statement: [{ type: 'AttributeInRange', attributeTag: 'tier', lower: 2, upper: 4 }],
        },
        {
            idQualifier: { type: 'cred', issuers: [0, 1] },
            statement: [
                { type: 'AttributeInRange', attributeTag: 'dob', lower: '18000101', upper: (c.statements as any)[1].statement[0].upper },
            ],
        },
    ]);
    assert.throws(() => issueChallenge(v, 0), HttpError);
    assert.throws(() => issueChallenge(v, 4), HttpError);
    assert.throws(() => issueChallenge(v, '2'), HttpError);
});

test('honest presentation gets a signed attestation for the proving account', async () => {
    const { v, chain, clock } = makeVerifier();
    const c = issueChallenge(v, 2);
    chain.presentation = honestAnswer(c as any);
    const out = await attest(v, { challenge: c.challenge, presentation: {} });

    assert.equal(out.attestation.borrower, BORROWER);
    assert.equal(out.attestation.tier, 2);
    assert.equal(out.attestation.expiry, new Date(clock.t + 300_000).toISOString());
    assert.ok(Number.isSafeInteger(out.attestation.nonce) && out.attestation.nonce > 0);

    const msg = borrowMessage(POOL, {
        borrower: AccountAddress.fromBase58(BORROWER).decodedAddress,
        tier: 2,
        expiry: BigInt(clock.t + 300_000),
        nonce: BigInt(out.attestation.nonce),
    });
    const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), v.signer.publicKey]);
    assert.ok(verify(null, msg, createPublicKey({ key: spki, format: 'der', type: 'spki' }), Buffer.from(out.signature, 'hex')));

    // The credential is in the private record, never in the response.
    assert.ok(!JSON.stringify(out).includes(HOLDER));
    const [rec] = v.records.all();
    assert.deepEqual(rec.credential, { registry: { index: '5000', subindex: '0' }, holder: HOLDER });
    assert.equal(rec.status, 'pending');
    assert.equal(rec.nonce, String(out.attestation.nonce));
});

test('a challenge can be answered once, and not after it expires', async () => {
    const { v, chain, clock } = makeVerifier();
    const c = issueChallenge(v, 1);
    chain.presentation = honestAnswer(c as any);
    await attest(v, { challenge: c.challenge, presentation: {} });
    await rejects(attest(v, { challenge: c.challenge, presentation: {} }), 'unknown_challenge');

    const c2 = issueChallenge(v, 1);
    chain.presentation = honestAnswer(c2 as any);
    clock.t += 300_001;
    await rejects(attest(v, { challenge: c2.challenge, presentation: {} }), 'unknown_challenge');
});

test('rejects invalid proofs and answers to another challenge', async () => {
    const { v, chain } = makeVerifier();
    let c = issueChallenge(v, 1);
    chain.presentation = new Error('bad proof');
    await rejects(attest(v, { challenge: c.challenge, presentation: {} }), 'invalid_presentation');

    c = issueChallenge(v, 1);
    chain.presentation = { ...honestAnswer(c as any), challenge: 'ff'.repeat(32) };
    await rejects(attest(v, { challenge: c.challenge, presentation: {} }), 'wrong_challenge');
});

test('rejects a lower tier proof than the one claimed', async () => {
    const { v, chain } = makeVerifier();
    const low = issueChallenge(v, 1);
    const high = issueChallenge(v, 3);
    // Proof of tier >= 1, submitted against a tier-3 challenge.
    chain.presentation = { ...honestAnswer(low as any), challenge: high.challenge };
    await rejects(attest(v, { challenge: high.challenge, presentation: {} }), 'wrong_statements');
});

test('rejects a missing age proof, an extra credential, or a missing tier credential', async () => {
    const { v, chain } = makeVerifier();
    for (const mutate of [
        (p: ReturnType<typeof honestAnswer>) => p.credentials.splice(1, 1), // no Concordium ID
        (p: ReturnType<typeof honestAnswer>) => p.credentials.splice(0, 1), // no tier credential
        (p: ReturnType<typeof honestAnswer>) => p.credentials.push(p.credentials[1]), // two IDs
    ]) {
        const c = issueChallenge(v, 2);
        const p = honestAnswer(c as any);
        mutate(p);
        chain.presentation = p;
        await rejects(attest(v, { challenge: c.challenge, presentation: {} }), 'wrong_credentials');
    }
    const c = issueChallenge(v, 2);
    const p = honestAnswer(c as any);
    p.credentials[1] = { ...p.credentials[1], statement: [] } as any; // ID present, age not proven
    chain.presentation = p;
    await rejects(attest(v, { challenge: c.challenge, presentation: {} }), 'wrong_statements');
});

test('rejects untrusted issuers and inactive credentials', async () => {
    const { v, chain } = makeVerifier();
    const cases: [(p: ReturnType<typeof honestAnswer>) => void, string][] = [
        [(p) => ((p.credentials[0] as any).registry = { ...REGISTRY, index: 9n }), 'untrusted_issuer'],
        [(p) => ((p.credentials[1] as any).issuer = 4), 'untrusted_identity_provider'],
        [(p) => (p.credentials[0].status = CredentialStatus.Revoked), 'credential_not_active'],
        [(p) => (p.credentials[1].status = CredentialStatus.Expired), 'credential_not_active'],
    ];
    for (const [mutate, code] of cases) {
        const c = issueChallenge(v, 2);
        const p = honestAnswer(c as any);
        mutate(p);
        chain.presentation = p;
        await rejects(attest(v, { challenge: c.challenge, presentation: {} }), code);
    }
    assert.equal(v.records.all().length, 0, 'nothing recorded for rejected presentations');
});
