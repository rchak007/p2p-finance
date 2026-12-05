import { useEffect, useState } from 'react';
import { REGISTRY, badgeCheckUrl, checkAgents, type AgentCheck } from './agents';

export function AgentsCard() {
    const [checks, setChecks] = useState<AgentCheck[] | null>(null);
    const [open, setOpen] = useState<string | null>(null);

    useEffect(() => {
        checkAgents().then(setChecks);
    }, []);

    const all = checks?.every((c) => c.ok);
    return (
        <section className="card">
            <header>
                <h2>Who you're dealing with</h2>
                {checks && <span className={`badge ${all ? 'good' : 'bad'}`}>{all ? 'All agents verified' : 'Check failed'}</span>}
            </header>
            <p>
                Two automated services act in this app. Each is a registered agent on Concordium's Agent Registry ({REGISTRY}),
                owned by an account with a verified identity. Your browser checks their badges before sending them anything.
            </p>
            {!checks ? (
                <p className="status busy">Checking agent badges…</p>
            ) : (
                <div className="agents">
                    {checks.map((c) => (
                        <div key={c.ref.badge} className={`agent ${c.ok ? 'ok' : 'fail'}`}>
                            <div className="agent-head">
                                <span className="agent-mark" aria-hidden="true">
                                    {c.ok ? '✓' : '✕'}
                                </span>
                                <div>
                                    <h3>{c.ref.title}</h3>
                                    <span className="agent-sub">
                                        Agent #{c.ref.tokenId} · {c.ref.does}
                                        {c.identityProvider ? ` · owner verified by ${c.identityProvider}` : ''}
                                    </span>
                                </div>
                            </div>
                            <button className="link" onClick={() => setOpen(open === c.ref.badge ? null : c.ref.badge)}>
                                {open === c.ref.badge ? 'Hide checks' : 'Show checks'}
                            </button>
                            {open === c.ref.badge && (
                                <ul className="checks">
                                    {c.checks.map((k) => (
                                        <li key={k.label} className={k.ok ? 'ok' : 'fail'}>
                                            {k.ok ? '✓' : '✕'} {k.label}
                                        </li>
                                    ))}
                                    {c.error && <li className="fail">✕ {c.error}</li>}
                                    <li className="links">
                                        Badge <code>{c.ref.badge}</code> ·{' '}
                                        <a href={badgeCheckUrl(c.ref.badge)} target="_blank" rel="noreferrer">
                                            Concordium's verdict
                                        </a>
                                        {c.cardUrl && (
                                            <>
                                                {' '}
                                                ·{' '}
                                                <a href={c.cardUrl} target="_blank" rel="noreferrer">
                                                    Agent Card
                                                </a>
                                            </>
                                        )}
                                    </li>
                                </ul>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
