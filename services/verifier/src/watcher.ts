import type { Chain } from './chain.ts';
import type { Keeper } from './keeper.ts';
import { defaultReached } from './schedule.ts';
import type { ContractRef, Loan } from './message.ts';
import type { LoanRecord, RecordStore } from './records.ts';
import type { Reporter } from './reporter.ts';

export type SweepResult = { opened: number; closed: number; expired: number; marked: number; reported: number; errors: number };

/**
 * One pass over the private records. For each, ask the pool for the
 * borrower's loan and act:
 * - loan with this nonce, defaulted   → report the credential, then forget it
 * - loan with this nonce, not defaulted → mark open, keep watching; if a keeper is
 *   set and the loan is in default, call markDefault (reported on the next pass)
 * - no such loan, record was open     → repaid, forget it
 * - no such loan, attestation expired → never used, forget it
 */
export async function sweep(
    deps: { chain: Chain; records: RecordStore; reporter: Reporter; pool: ContractRef; now: () => number; keeper?: Keeper },
    graceMs = 10 * 60_000,
): Promise<SweepResult> {
    const r: SweepResult = { opened: 0, closed: 0, expired: 0, marked: 0, reported: 0, errors: 0 };
    for (const rec of deps.records.all()) {
        let loan: Loan | null;
        try {
            loan = await deps.chain.loanOf(deps.pool, rec.borrower);
        } catch {
            r.errors++;
            continue;
        }
        const ours = loan !== null && loan.nonce.toString() === rec.nonce;
        if (ours && loan!.defaulted) {
            try {
                await deps.reporter.report(defaultReport(deps.pool, rec, loan!, deps.now()));
                deps.records.delete(rec.nonce);
                r.reported++;
            } catch {
                r.errors++; // keep the record, retry next pass
            }
        } else if (ours) {
            if (rec.status === 'pending') {
                deps.records.put({ ...rec, status: 'open' });
                r.opened++;
            }
            if (deps.keeper && defaultReached(loan!, deps.keeper.defaultAfterMs, deps.now())) {
                try {
                    await deps.keeper.markDefault(deps.pool, rec.borrower);
                    r.marked++;
                } catch {
                    r.errors++;
                }
            }
        } else if (rec.status === 'open') {
            deps.records.delete(rec.nonce);
            r.closed++;
        } else if (deps.now() > rec.expiry + graceMs) {
            deps.records.delete(rec.nonce);
            r.expired++;
        }
    }
    return r;
}

export type DefaultReport = {
    type: 'p2pfinance.default.v1';
    pool: { index: string; subindex: string };
    borrower: string;
    nonce: string;
    tier: number;
    credential: LoanRecord['credential'];
    principalMicroCcd: string;
    remainingMicroCcd: string;
    loanStart: string;
    reportedAt: string;
};

export function defaultReport(pool: ContractRef, rec: LoanRecord, loan: Loan, now: number): DefaultReport {
    return {
        type: 'p2pfinance.default.v1',
        pool: { index: pool.index.toString(), subindex: pool.subindex.toString() },
        borrower: rec.borrower,
        nonce: rec.nonce,
        tier: rec.tier,
        credential: rec.credential,
        principalMicroCcd: loan.principal.toString(),
        remainingMicroCcd: (loan.totalDue - loan.repaid).toString(),
        loanStart: new Date(Number(loan.start)).toISOString(),
        reportedAt: new Date(now).toISOString(),
    };
}
