// The pool's installment schedule, mirrored from contracts/p2p-lending/src/lib.rs
// (`Loan::due_after`, `next_installment`, `default_reached`). The contract is the
// authority: if this disagrees, `markDefault` simply rejects with NotInDefault.
import type { Loan } from './message.ts';

export function dueAfter(l: Loan, k: number): bigint {
    const kk = BigInt(Math.min(k, l.installments));
    return (l.totalDue * kk) / BigInt(l.installments);
}

export function nextInstallment(l: Loan): number {
    let k = Number((l.repaid * BigInt(l.installments)) / l.totalDue);
    while (k < l.installments && dueAfter(l, k + 1) <= l.repaid) k++;
    while (k > 0 && dueAfter(l, k) > l.repaid) k--;
    return Math.min(k + 1, l.installments);
}

export function defaultReached(l: Loan, defaultAfterMs: number, nowMs: number): boolean {
    if (l.repaid >= l.totalDue) return false;
    const oldestDeadline = l.start + l.installmentPeriod * BigInt(nextInstallment(l));
    return BigInt(nowMs) >= oldestDeadline + BigInt(defaultAfterMs);
}
