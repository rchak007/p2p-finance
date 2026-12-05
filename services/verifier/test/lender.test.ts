import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CredentialStatus } from '@concordium/web-sdk';
import { HttpError, attest, issueChallenge, issueLenderChallenge, verifyLender } from '../src/attest.ts';
import { BORROWER, HOLDER, REGISTRY, makeVerifier } from './helpers.ts';

async function rejects(p: Promise<unknown>, code: string) {
    await assert.rejects(p, (e: unknown) => e instanceof HttpError && e.code === code);
}

type C = { challenge: string; statements: { idQualifier: { type: string }; statement: unknown[] }[] };
const idOnly = (c: C, over: Record<string, unknown> = {}) => ({
    challenge: c.challenge,
    credentials: [
        { kind: 'account' as const, issuer: 1, account: BORROWER, status: CredentialStatus.Active, statement: c.statements[0].statement, ...over },
    ],
});

test('lender challenge asks only for age >= 18 from accepted IdPs', () => {
    const { v } = makeVerifier();
    const c = issueLenderChallenge(v) as C;
    assert.equal(c.statements.length, 1);
    assert.deepEqual((c.statements[0] as any).idQualifier, { type: 'cred', issuers: [0, 1] });
    assert.equal((c.statements[0].statement[0] as any).attributeTag, 'dob');
});

test('honest lender proof returns the proving account, once', async () => {
    const { v, chain } = makeVerifier();
    const c = issueLenderChallenge(v) as C;
    chain.presentation = idOnly(c);
    const out = await verifyLender(v, { challenge: c.challenge, presentation: {} });
    assert.equal(out.verified, true);
    assert.equal(out.account, BORROWER);
    assert.equal(v.records.all().length, 0);
    await rejects(verifyLender(v, { challenge: c.challenge, presentation: {} }), 'unknown_challenge');
});

test('lender proof rejects untrusted IdP, inactive credential, wrong statement, extra credential', async () => {
    const { v, chain } = makeVerifier();
    const cases: [Record<string, unknown> | 'extra', string][] = [
        [{ issuer: 7 }, 'untrusted_identity_provider'],
        [{ status: CredentialStatus.Revoked }, 'credential_not_active'],
        [{ statement: [] }, 'wrong_statements'],
        ['extra', 'wrong_credentials'],
    ];
    for (const [over, code] of cases) {
        const c = issueLenderChallenge(v) as C;
        const p = idOnly(c, over === 'extra' ? {} : over);
        if (over === 'extra') {
            (p.credentials as unknown[]).push({ kind: 'web3', registry: REGISTRY, holder: HOLDER, status: CredentialStatus.Active, statement: [] });
        }
        chain.presentation = p;
        await rejects(verifyLender(v, { challenge: c.challenge, presentation: {} }), code);
    }
});

test('lender and borrower challenges cannot be swapped', async () => {
    const { v, chain } = makeVerifier();
    const lc = issueLenderChallenge(v) as C;
    chain.presentation = idOnly(lc);
    await rejects(attest(v, { challenge: lc.challenge, presentation: {} }), 'wrong_challenge');
    const bc = issueChallenge(v, 1);
    await rejects(verifyLender(v, { challenge: bc.challenge, presentation: {} }), 'wrong_challenge');
});
