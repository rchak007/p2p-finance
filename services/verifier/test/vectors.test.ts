// Same vectors as contracts/p2p-lending/tests/vectors.rs. If the contract's
// byte formats change, both files change together.
import assert from 'node:assert/strict';
import { verify, createPublicKey } from 'node:crypto';
import { test } from 'node:test';
import { borrowMessage, decodeOptionLoan } from '../src/message.ts';
import { Ed25519Signer } from '../src/signer.ts';

const BORROW_MESSAGE_HEX =
    '50325046696e616e63652f626f72726f772f7631e11000000000000000000000000000000303030303030303030303030303030303030303030303030303030303030303020068e5cf8b0100000807060504030201';
const LOAN_HEX = '0100e1f50500000000402c420600000000a5e6080000000000020068e5cf8b010000009749010000000068010000080706050403020101';
const VERIFIER_PUBKEY_HEX = 'ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c';

test('borrow message matches the contract', () => {
    const msg = borrowMessage(
        { index: 4321n, subindex: 0n },
        { borrower: new Uint8Array(32).fill(3), tier: 2, expiry: 1_700_000_000_000n, nonce: 0x0102030405060708n },
    );
    assert.equal(msg.toString('hex'), BORROW_MESSAGE_HEX);
});

test('loanOf return value decodes', () => {
    assert.deepEqual(decodeOptionLoan(Buffer.from(LOAN_HEX, 'hex')), {
        principal: 100_000_000n,
        totalDue: 105_000_000n,
        repaid: 583_333n,
        tier: 2,
        start: 1_700_000_000_000n,
        installmentPeriod: 21_600_000n,
        installments: 360,
        nonce: 0x0102030405060708n,
        defaulted: true,
    });
    assert.equal(decodeOptionLoan(Buffer.from([0])), null);
    assert.throws(() => decodeOptionLoan(Buffer.from([1, 2, 3])));
});

test('signer derives the same public key as ed25519-dalek, and signatures verify', () => {
    const s = new Ed25519Signer(new Uint8Array(32).fill(7));
    assert.equal(s.publicKeyHex, VERIFIER_PUBKEY_HEX);
    const msg = Buffer.from(BORROW_MESSAGE_HEX, 'hex');
    const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), s.publicKey]);
    const pub = createPublicKey({ key: spki, format: 'der', type: 'spki' });
    assert.ok(verify(null, msg, pub, s.sign(msg)));
});
