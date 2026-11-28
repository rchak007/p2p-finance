# The hackathon

Concordium **Trusted Agents** hackathon, run by Encode Club.

Workshop page:
<https://www.encodeclub.com/programmes/concordium-trusted-agents-hackathon/events/workshop-1-identity-worth-trusting>

## Dates

| Milestone | When |
|---|---|
| Checkpoint 1 — project, team, idea | **22 Nov 2026** — *status unknown, verify* |
| Office hours | Tuesdays and Fridays, 15:00 UTC, from 24 Nov |
| Submissions close, platform locks | **9 Dec 2026, 23:59 UTC** |
| Judging | 10–11 Dec 2026 |

## The entry rule, and the gap it created

An entry must make **real use of at least one** of:

- the Verified by Concordium badge
- the Agent Registry
- the ERC-8004 Agent Card
- x402 payments
- the hosted MCP / A2A server

**As originally conceived, this project would not have qualified.** A lending
protocol with human borrowers and a credit bureau uses the identity layer beautifully
and touches *none* of that list. The event is called Trusted Agents; an entry with no
agent in it can be bounced on entry criteria before the idea is ever assessed.

**The fix: the credit agency becomes a registered agent.** It mints an agent NFT,
carries a badge proving a real company operates it, publishes an Agent Card, is
discoverable over MCP, and charges per credit assessment through x402. That uses the
registry, the badge, x402 and MCP at once — and it is not decoration. "A credit
bureau that proves it is a real entity and never reveals your score" is a better
bureau.

This is already reflected in the component list in `01-project.md`. Do not lose it.

## What the submission needs

- A project description
- A **public repository** (this folder is not yet a git repo — fix before submission)
- A demo video, **three minutes maximum**
- A CCDExplorer link
- A short plan for going live

## How it will be judged

- Depth of use of Concordium identity, the Registry and payments
- A believable route to mainnet and real users
- Whether the core flow works end to end
- Whether it solves a real problem

**Transaction counts explicitly do not count.** That is a direct instruction to build
one thing that works rather than many that almost do.

## Scope to 9 December

Seventeen days from 22 Nov. A full lending protocol plus a credit bureau plus agent
plumbing will not land. This is what has to work end to end:

- [ ] Borrower holds a Concordium testnet account; `check_badge` confirms a verified human
- [ ] Credit agency registered as a CIS-8004 agent, with an Agent Card and a working badge
- [ ] Agency answers a credit query paid through x402
- [ ] Agency issues a tier credential to the borrower's wallet
- [ ] Borrower presents a zero-knowledge proof of tier — never the score
- [ ] Lending contract verifies badge plus tier proof, then releases USDC
- [ ] **Default path: agency revokes, borrower's tier drops to zero across every lender**

That last line is the one that makes the demo an argument rather than a slideshow. If
there is no answer to "what happens when they do not repay", the premise is theatre.

### Deliberately out of scope

Interest-rate curves. Liquidation logic. A real credit data source. Any lender UI
beyond the minimum. Multi-asset support. Mainnet.

Judging says transaction counts do not matter and a working core flow does. Build
accordingly.

### Practical notes

- Build on testnet throughout: CIS-8004 at `12802,0`, CIS-8 at `12801,0`. Module
  references are identical to mainnet, so the work ports cleanly.
- The hosted MCP server at `https://agent-registry-mcp.concordium.com/mcp` is open
  and unauthenticated. Point Claude Code at it directly — 41 tools, all live on testnet.
- Every `build_*` tool returns an **unsigned** payload. The server holds no keys, so
  a signing path is required: that is what `ccd-agent-kit`'s signer package is for.
- Testnet CCD comes from the faucet in the Concordium docs.

## Known gaps in this research

- The Encode workshop pages render client-side and expose only titles. Workshop
  content here comes from the announcement, the docs and the registry, **not from the
  recordings**. If the recordings become available, they may contradict something here.
- The 3M CCD prize pool appears in other entrants' repositories and is
  **unconfirmed**. The official page lists no amounts. Winners do get a route into the
  75M CCD grants programme, which favours projects with real usage.
