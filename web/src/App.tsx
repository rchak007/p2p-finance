import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { reads, verifier, type ApplyResult, type X402Payment, type LoanStatus, type PoolView, type Position } from './api';
import { AgentsCard } from './AgentsCard';
import { requireAgent } from './agents';
import { CONFIG } from './config';
import { ccd, duration, short, toMicro, when } from './format';
import { addTierCredential, checkCredit, connect, currentAccount, poolUpdate, prove, wallet } from './wallet';

type Tab = 'lend' | 'borrow';

function useAsync() {
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const run = useCallback(async (label: string, f: () => Promise<string | void>) => {
        setBusy(label);
        setError(null);
        setNote(null);
        try {
            const msg = await f();
            if (msg) setNote(msg);
        } catch (e) {
            setError((e as Error).message ?? String(e));
        } finally {
            setBusy(null);
        }
    }, []);
    return { busy, error, note, run };
}

function Status({ busy, error, note }: { busy: string | null; error: string | null; note: string | null }) {
    if (busy) return <p className="status busy">{busy}…</p>;
    if (error) return <p className="status error">{error}</p>;
    if (note) return <p className="status ok">{note}</p>;
    return null;
}

function Card({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
    return (
        <section className="card">
            <header>
                <h2>{title}</h2>
                {aside}
            </header>
            {children}
        </section>
    );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
    return (
        <div className="stat">
            <span>{label}</span>
            <strong>{value}</strong>
        </div>
    );
}

export function App() {
    const [account, setAccount] = useState<string | undefined>();
    const [tab, setTab] = useState<Tab>('borrow');
    const [pool, setPool] = useState<PoolView | null>(null);
    const [poolError, setPoolError] = useState<string | null>(null);
    const [tick, setTick] = useState(0);
    const refresh = useCallback(() => setTick((t) => t + 1), []);

    useEffect(() => {
        currentAccount().then(setAccount);
        wallet()
            .then((w) => w.on('accountChanged', (a: string) => setAccount(a)))
            .catch(() => {});
    }, []);

    useEffect(() => {
        reads.pool().then(
            (p) => {
                setPool(p);
                setPoolError(null);
            },
            (e) => setPoolError((e as Error).message),
        );
        const t = setInterval(() => reads.pool().then(setPool, () => {}), 30_000);
        return () => clearInterval(t);
    }, [tick]);

    return (
        <div className="page">
            <header className="top">
                <div className="brand">
                    <span className="logo">P2P</span>
                    <div>
                        <h1>P2P Finance</h1>
                        <p>Lending backed by identity, not collateral. Concordium testnet.</p>
                    </div>
                </div>
                {account ? (
                    <span className="account" title={account}>
                        {short(account)}
                    </span>
                ) : (
                    <ConnectButton onConnected={setAccount} />
                )}
            </header>

            <PoolCard pool={pool} error={poolError} />

            <AgentsCard />

            <nav className="tabs">
                <button className={tab === 'borrow' ? 'active' : ''} onClick={() => setTab('borrow')}>
                    Borrow
                </button>
                <button className={tab === 'lend' ? 'active' : ''} onClick={() => setTab('lend')}>
                    Lend
                </button>
            </nav>

            {!account ? (
                <Card title="Connect your wallet">
                    <p>
                        You need the Concordium Browser Wallet with a verified identity. Lenders need only that. Borrowers
                        also get a credit check from the P2P Credit Agency.
                    </p>
                    <ConnectButton onConnected={setAccount} />
                </Card>
            ) : tab === 'lend' ? (
                <Lend account={account} onChange={refresh} tick={tick} />
            ) : (
                <Borrow account={account} pool={pool} onChange={refresh} tick={tick} />
            )}

            <footer>
                Pool{' '}
                <a href={`${CONFIG.explorer}/?dcount=1&dentity=contract&dcontractAddressIndex=${CONFIG.pool.index}&dcontractAddressSubIndex=0`} target="_blank" rel="noreferrer">
                    {CONFIG.pool.index.toString()},0
                </a>{' '}
                · Credit registry {CONFIG.registry.index.toString()},0 · Your name, score and documents never leave your
                wallet.
            </footer>
        </div>
    );
}

function ConnectButton({ onConnected }: { onConnected: (a: string) => void }) {
    const { busy, error, run } = useAsync();
    return (
        <div>
            <button className="primary" disabled={!!busy} onClick={() => run('Connecting', async () => onConnected(await connect()))}>
                Connect wallet
            </button>
            {error && <p className="status error">{error}</p>}
        </div>
    );
}

function PoolCard({ pool, error }: { pool: PoolView | null; error: string | null }) {
    if (error) return <Card title="Pool">{<p className="status error">{error}</p>}</Card>;
    if (!pool) return <Card title="Pool">Loading…</Card>;
    const [fair, good] = pool.tier_limits;
    return (
        <Card title="Pool">
            <div className="stats">
                <Stat label="Available to borrow" value={ccd(pool.liquidity)} />
                <Stat label="Lent out" value={ccd(pool.outstanding_principal)} />
                <Stat label="Pool value" value={ccd(pool.pool_value)} />
                <Stat label="Open loans" value={pool.open_loans} />
            </div>
            <p className="terms">
                {Number(pool.interest_bps) / 100}% flat interest · {duration(pool.term)} · a payment every{' '}
                {duration(pool.installment_period)} · good credit up to {ccd(good ?? '0', 0)}, fair up to {ccd(fair ?? '0', 0)} ·
                no late fees · in default {duration(pool.default_after)} after a missed payment
            </p>
        </Card>
    );
}

const LENDER_KEY = (a: string) => `p2p:lender:${CONFIG.pool.index}:${a}`;
const lenderVerified = (a: string): string | null => {
    try {
        return localStorage.getItem(LENDER_KEY(a));
    } catch {
        return null;
    }
};

/** Zero-knowledge "I'm 18+ with a Concordium ID" check, verified by our verifier. Returns the account that proved it. */
async function proveLender(account: string): Promise<string> {
    await requireAgent('verifier');
    const c = await verifier.lenderChallenge();
    const presentation = await prove(c.challenge, c.statements);
    const r = await verifier.lenderVerify(c.challenge, presentation);
    if (r.account !== account) throw new Error('The proof came from a different account than the one connected. Pick the same account in the wallet.');
    try {
        localStorage.setItem(LENDER_KEY(account), r.verifiedAt);
    } catch {
        /* forgotten next visit; the lender just proves again */
    }
    return r.verifiedAt;
}

function Lend({ account, onChange, tick }: { account: string; onChange: () => void; tick: number }) {
    const [pos, setPos] = useState<Position | null>(null);
    const [amount, setAmount] = useState('100');
    const [verifiedAt, setVerifiedAt] = useState<string | null>(() => lenderVerified(account));
    const { busy, error, note, run } = useAsync();

    useEffect(() => {
        reads.position(account).then(setPos, () => setPos(null));
    }, [account, tick]);
    useEffect(() => setVerifiedAt(lenderVerified(account)), [account]);

    return (
        <Card title="Lend" aside={verifiedAt ? <span className="badge good">Identity verified · 18+</span> : undefined}>
            <p>
                Deposit CCD and receive pool shares. Borrowers' interest raises the value of every share. Nobody learns who
                you are, and you never learn who borrowed.
            </p>
            {!verifiedAt && (
                <div className="verify">
                    <h3>Verify your identity</h3>
                    <p>
                        Your wallet proves, with zero knowledge, that this account belongs to a verified person aged 18 or over.
                        The pool learns nothing else: not your name, not your birth date.
                    </p>
                    <button
                        className="primary"
                        disabled={!!busy}
                        onClick={() =>
                            run('Waiting for the proof (approve in your wallet)', async () => {
                                setVerifiedAt(await proveLender(account));
                                return 'Identity verified. You can deposit now.';
                            })
                        }
                    >
                        Verify identity (18+)
                    </button>
                </div>
            )}
            <div className="stats">
                <Stat label="Your deposit is worth" value={pos ? ccd(pos.value, 6) : '…'} />
                <Stat label="Your shares" value={pos ? Number(pos.shares).toLocaleString() : '…'} />
            </div>
            <div className="row">
                <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="Amount in CCD" />
                <span className="unit">CCD</span>
                <button
                    className="primary"
                    disabled={!!busy || !verifiedAt}
                    title={verifiedAt ? undefined : 'Verify your identity first'}
                    onClick={() =>
                        run('Depositing (approve in your wallet)', async () => {
                            await poolUpdate(account, 'deposit', { amountMicro: toMicro(amount) });
                            onChange();
                            return `Deposited ${amount} CCD.`;
                        })
                    }
                >
                    Deposit
                </button>
                <button
                    disabled={!!busy}
                    onClick={() =>
                        run('Withdrawing (approve in your wallet)', async () => {
                            await poolUpdate(account, 'withdraw', { params: toMicro(amount).toString() });
                            onChange();
                            return `Withdrew ${amount} CCD.`;
                        })
                    }
                >
                    Withdraw
                </button>
            </div>
            <Status busy={busy} error={error} note={note} />
        </Card>
    );
}

type Saved = { tier: number; band: string; credential: boolean };
const KEY = (a: string) => `p2p:${CONFIG.pool.index}:${a}`;
const load = (a: string): Saved | null => {
    try {
        return JSON.parse(localStorage.getItem(KEY(a)) ?? 'null');
    } catch {
        return null;
    }
};
const save = (a: string, s: Saved | null) => {
    try {
        if (s) localStorage.setItem(KEY(a), JSON.stringify(s));
        else localStorage.removeItem(KEY(a));
    } catch {
        /* storage unavailable: the flow still works, it just forgets between visits */
    }
};

function Borrow({ account, pool, onChange, tick }: { account: string; pool: PoolView | null; onChange: () => void; tick: number }) {
    const [loan, setLoan] = useState<LoanStatus | null | undefined>(undefined);
    const [saved, setSaved] = useState<Saved | null>(() => load(account));
    const [decision, setDecision] = useState<ApplyResult | null>(null);
    const [amount, setAmount] = useState('');
    const { busy, error, note, run } = useAsync();

    useEffect(() => {
        setSaved(load(account));
        setDecision(null);
    }, [account]);
    useEffect(() => {
        reads.loan(account).then(setLoan, () => setLoan(null));
        const t = setInterval(() => reads.loan(account).then(setLoan, () => {}), 30_000);
        return () => clearInterval(t);
    }, [account, tick]);

    const remember = (s: Saved | null) => {
        save(account, s);
        setSaved(s);
    };

    if (loan === undefined) return <Card title="Borrow">Loading…</Card>;
    if (loan) return <LoanPanel account={account} loan={loan} onChange={onChange} />;

    const tier = saved?.tier ?? (decision?.approved ? decision.tier : 0);
    const limit = tier && pool ? pool.tier_limits[tier - 1] : undefined;

    return (
        <Card title="Borrow">
            <ol className="steps">
                <li className={saved || decision ? 'done' : 'current'}>
                    <h3>1. Credit check</h3>
                    <p>
                        The P2P Credit Agency checks your credit file. You sign a message to prove this account is yours. The
                        platform pays the agency for the check; you pay nothing.
                    </p>
                    {decision && !decision.approved && (
                        <p className="status error">
                            Declined. {decision.reason}
                        </p>
                    )}
                    {(saved || decision?.approved) && (
                        <p className="status ok">
                            Approved: {saved?.band ?? (decision as { band: string }).band} credit, up to {limit ? ccd(limit, 0) : '…'}.
                        </p>
                    )}
                    {decision?.payment && <PaymentNote p={decision.payment} />}
                    {!saved && (
                        <button
                            className="primary"
                            disabled={!!busy}
                            onClick={() =>
                                run('Waiting for your signature, then the platform pays the agency for your check', async () => {
                                    const d = await checkCredit(account);
                                    setDecision(d);
                                })
                            }
                        >
                            {decision ? 'Check again' : 'Check my credit'}
                        </button>
                    )}
                </li>

                <li className={saved?.credential ? 'done' : decision?.approved ? 'current' : ''}>
                    <h3>2. Credit credential</h3>
                    <p>
                        The agency puts a credential in your wallet saying your tier. Only the tier band, never your score.
                    </p>
                    {decision?.approved && !saved?.credential && (
                        <button
                            className="primary"
                            disabled={!!busy}
                            onClick={() =>
                                run('Approve the credential in your wallet', async () => {
                                    await addTierCredential(decision.issueToken, decision.tier);
                                    remember({ tier: decision.tier, band: decision.band, credential: true });
                                    return 'Credential added to your wallet.';
                                })
                            }
                        >
                            Add credential to wallet
                        </button>
                    )}
                    {saved?.credential && <p className="status ok">In your wallet (tier {saved.tier}).</p>}
                </li>

                <li className={saved?.credential ? 'current' : ''}>
                    <h3>3. Prove and borrow</h3>
                    <p>
                        Your wallet proves "tier ≥ {tier || 'N'} and age 18+" with zero knowledge. The pool sees the tier and
                        nothing else.
                    </p>
                    {saved?.credential && (
                        <div className="row">
                            <input
                                value={amount}
                                placeholder={limit ? `up to ${Number(limit) / 1e6}` : ''}
                                onChange={(e) => setAmount(e.target.value)}
                                inputMode="decimal"
                                aria-label="Amount in CCD"
                            />
                            <span className="unit">CCD</span>
                            <button
                                className="primary"
                                disabled={!!busy || !amount}
                                onClick={() =>
                                    run('Prove in your wallet, then approve the loan', async () => {
                                        const micro = toMicro(amount);
                                        await requireAgent('verifier');
                                        const c = await verifier.challenge(saved.tier);
                                        const presentation = await prove(c.challenge, c.statements);
                                        const a = await verifier.attest(c.challenge, presentation);
                                        await poolUpdate(account, 'borrow', {
                                            params: { attestation: a.attestation, signature: a.signature, amount: micro.toString() },
                                            energy: 20_000,
                                        });
                                        onChange();
                                        return `Borrowed ${amount} CCD.`;
                                    })
                                }
                            >
                                Borrow
                            </button>
                        </div>
                    )}
                    {saved && (
                        <button className="link" onClick={() => remember(null)}>
                            Start over
                        </button>
                    )}
                </li>
            </ol>
            <Status busy={busy} error={error} note={note} />
        </Card>
    );
}

function LoanPanel({ account, loan, onChange }: { account: string; loan: LoanStatus; onChange: () => void }) {
    const { busy, error, note, run } = useAsync();
    const l = loan.loan;
    const paidPct = Number((BigInt(l.repaid) * 1000n) / BigInt(l.total_due)) / 10;
    const behind = BigInt(loan.arrears) > 0n;
    const pay = (label: string, micro: string) =>
        run(`Paying ${ccd(micro, 6)} (approve in your wallet)`, async () => {
            await poolUpdate(account, 'repay', { amountMicro: BigInt(micro) });
            onChange();
            return `Paid ${ccd(micro, 6)} (${label}).`;
        });

    return (
        <Card
            title="Your loan"
            aside={
                l.defaulted ? (
                    <span className="badge bad">Defaulted</span>
                ) : behind ? (
                    <span className="badge warn">Behind</span>
                ) : (
                    <span className="badge good">On schedule</span>
                )
            }
        >
            <div className="stats">
                <Stat label="Borrowed" value={ccd(l.principal)} />
                <Stat label="Total to repay" value={ccd(l.total_due)} />
                <Stat label="Paid" value={`${ccd(l.repaid)} (${paidPct}%)`} />
                <Stat label="Remaining" value={ccd(loan.remaining)} />
            </div>
            <div className="progress">
                <div style={{ width: `${paidPct}%` }} />
            </div>
            <div className="stats">
                <Stat label="Overdue now" value={ccd(loan.arrears, 6)} />
                <Stat label={`Payment ${loan.next_installment} of ${l.installments} due`} value={when(loan.next_deadline)} />
                <Stat label="Payments due so far" value={`${loan.installments_passed} of ${l.installments}`} />
            </div>

            {l.defaulted && (
                <p className="status error">
                    This loan is in default. It has been reported to the credit agency: the credit credential is revoked, the
                    credit file is marked, and the debt is referred to collections. Paying it off still closes the loan.
                </p>
            )}
            {!l.defaulted && loan.can_be_defaulted && (
                <p className="status error">
                    A payment is more than {'a day'} overdue. The loan will be marked defaulted and reported unless the overdue
                    amount is paid now.
                </p>
            )}

            <div className="row wrap">
                {behind && (
                    <button className="primary" disabled={!!busy} onClick={() => pay('overdue amount', loan.arrears)}>
                        Pay overdue {ccd(loan.arrears, 6)}
                    </button>
                )}
                <button className={behind ? '' : 'primary'} disabled={!!busy} onClick={() => pay('next payment', loan.to_next_installment)}>
                    Pay next payment {ccd(loan.to_next_installment, 6)}
                </button>
                <button disabled={!!busy} onClick={() => pay('paid off', loan.remaining)}>
                    Pay off {ccd(loan.remaining)}
                </button>
                {loan.can_be_defaulted && !l.defaulted && (
                    <button
                        className="danger"
                        disabled={!!busy}
                        onClick={() =>
                            run('Marking default (approve in your wallet)', async () => {
                                await poolUpdate(account, 'markDefault', { params: account });
                                onChange();
                            })
                        }
                    >
                        Mark default
                    </button>
                )}
            </div>
            <Status busy={busy} error={error} note={note} />
        </Card>
    );
}

function PaymentNote({ p }: { p: X402Payment }) {
    return (
        <p className="x402">
            <span className="badge good">x402</span> The platform (agent #1756) paid the Credit Agency (agent #1755){' '}
            {ccd(p.amountMicroCcd, 0)} for this check.{' '}
            <a href={`${CONFIG.explorer}/?dcount=1&dentity=transaction&dhash=${p.transaction}`} target="_blank" rel="noreferrer">
                View payment
            </a>
        </p>
    );
}
