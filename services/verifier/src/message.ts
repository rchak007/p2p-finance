// Byte formats shared with the p2p-lending contract. Pinned by the vectors in
// contracts/p2p-lending/tests/vectors.rs and test/vectors.test.ts.

export const BORROW_DOMAIN = Buffer.from('P2PFinance/borrow/v1', 'utf8');

export type ContractRef = { index: bigint; subindex: bigint };

export type Attestation = {
    /** 32-byte account address. */
    borrower: Uint8Array;
    tier: number;
    /** Milliseconds since the Unix epoch. */
    expiry: bigint;
    nonce: bigint;
};

export type Loan = {
    principal: bigint; // microCCD
    totalDue: bigint; // principal + interest
    repaid: bigint;
    tier: number;
    start: bigint; // ms
    installmentPeriod: bigint; // ms
    installments: number;
    nonce: bigint;
    defaulted: boolean;
};

function u64(n: bigint): Buffer {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(n);
    return b;
}

function u8(n: number): Buffer {
    if (!Number.isInteger(n) || n < 0 || n > 255) throw new Error(`not a u8: ${n}`);
    return Buffer.from([n]);
}

export function contractBytes(c: ContractRef): Buffer {
    return Buffer.concat([u64(c.index), u64(c.subindex)]);
}

/** Serialized `Attestation`, the parameter of the contract's `borrowMessage` view. */
export function attestationBytes(a: Attestation): Buffer {
    if (a.borrower.length !== 32) throw new Error('borrower must be 32 bytes');
    return Buffer.concat([Buffer.from(a.borrower), u8(a.tier), u64(a.expiry), u64(a.nonce)]);
}

/** The exact bytes the verifier signs: domain ‖ pool address ‖ attestation. */
export function borrowMessage(pool: ContractRef, a: Attestation): Buffer {
    return Buffer.concat([BORROW_DOMAIN, contractBytes(pool), attestationBytes(a)]);
}

const LOAN_LEN = 8 * 3 + 1 + 8 + 8 + 4 + 8 + 1;

/** Decode the `loanOf` return value, `Option<Loan>`. */
export function decodeOptionLoan(bytes: Uint8Array): Loan | null {
    const b = Buffer.from(bytes);
    if (b.length === 1 && b[0] === 0) return null;
    if (b.length !== 1 + LOAN_LEN || b[0] !== 1) throw new Error(`unexpected loanOf return value (${b.length} bytes)`);
    let o = 1;
    const next64 = () => {
        const v = b.readBigUInt64LE(o);
        o += 8;
        return v;
    };
    const next8 = () => b[o++];
    const next32 = () => {
        const v = b.readUInt32LE(o);
        o += 4;
        return v;
    };
    const principal = next64();
    const totalDue = next64();
    const repaid = next64();
    const tier = next8();
    const start = next64();
    const installmentPeriod = next64();
    const installments = next32();
    const nonce = next64();
    const defaulted = next8();
    if (defaulted > 1) throw new Error('bad bool in loanOf return value');
    return { principal, totalDue, repaid, tier, start, installmentPeriod, installments, nonce, defaulted: defaulted === 1 };
}
