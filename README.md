![P2P Finance: identity-backed lending on Concordium](docs/images/banner.jpg)

# P2P Finance

**Undercollateralised peer-to-peer lending on Concordium.** Every borrower is a
verified human. Lenders stay anonymous. The collateral is identity plus a credit
tier proven in zero knowledge, not deposited assets.

**Live on testnet:** https://p2p-finance-green.vercel.app ·
**Demo video:** https://youtu.be/Csb17hCrNo8 ·
**Hackathon submission:** [`SUBMISSION.md`](SUBMISSION.md) ·
**Test report:** [`docs/10-testing.md`](docs/10-testing.md)

---

## The problem

On-chain lending today demands 150% or more in collateral. Lenders aren't being
unreasonable: a borrower is just an address that can vanish and come back as a fresh
one. So DeFi lending only serves people who already have more money than they want to
borrow, which is exactly the people who don't need a loan.

Every attempt at undercollateralised DeFi lending has had to bolt identity on from
outside: a centralised whitelist, an off-chain legal agreement, or an underwriter
holding the keys.

## The approach

Concordium is the only chain where **identity is a property of the account itself**.
Every account is backed by an identity object issued by a regulated identity provider,
after a document check and a liveness scan. P2P Finance builds on that:

| Role | What they hold | What they reveal |
|---|---|---|
| **Borrower** | A Concordium ID and a tier credential in their wallet | Zero-knowledge proofs of their tier and that they are over 18, nothing else |
| **Credit agency** | The borrower's score | Only a tier band (never the score), as a Web3 ID credential |
| **Lenders** | CCD in the pool | A zero-knowledge proof that a verified person aged 18+ is behind the account, nothing else |
| **Lending pool** | The funds and the loan book | Loans are public but pseudonymous |

Both automated services are **registered CIS-8004 agents** on Concordium's Agent
Registry (testnet `12802,0`), each owned by an account verified by Concordium's
business identity provider:

| Agent | Badge | Does |
|---|---|---|
| P2P Credit Agency, #1755 | `JyP9Y289L4iAjXLjRALLU` | Credit check, issues and revokes tier credentials |
| P2P Finance Pool Verifier, #1756 | `JyP9Y3DdG6D6ZeaatWkc6` | Checks proofs, signs borrow attestations, marks defaults |

The website checks both badges in the browser before it sends either service anything:
the agent is Active, its Agent Card matches the on-chain SHA-256 anchor (hashed in the
browser), the owner is the expected account, and that owner has a verified Concordium ID.
If a check fails, the site refuses to contact that agent.

**Agent-to-agent settlement over x402.** The platform buys each credit check from the
agency for **5 CCD**, the way a bank pays a bureau per report; the borrower pays nothing.
The verifier forwards the borrower's signed request to the agency, gets `402 Payment
Required`, and pays with the official `@x402/concordium` scheme (exact, testnet). A
facilitator run by a third account (Facilitator1) checks the payment, pays the network
fee as sponsor, and settles it; only then does the agency return its decision. Before
paying, the verifier checks that the payee is the agency agent's owner account and the
price is at most 5 CCD. First paid check: transaction
`6fe45e46ae1468d302b88355838a9c636f6c39fa716c1b5a3ee4c5971858d553` (Operator1 → Agency1,
5 CCD, sponsored by Facilitator1). Protocol-Level Locks, which would hold funds until
delivery, are not released on Concordium yet; that part is on the roadmap.

## How a loan works

```
                       ┌─────────────────────────────┐
                       │ Credit agency (CIS-8004)    │
                       │ scores off-chain, issues a  │
                       │ tier credential, then stops │
                       └──────────────┬──────────────┘
                                      │ tier credential (Web3 ID)
                                      ▼
┌──────────────────┐  ZK proof   ┌──────────────┐  signed attestation  ┌──────────────────┐
│ Borrower wallet  │ ──of tier─► │ Verifier     │ ───{account, tier}──►│ Lending pool     │──► funds
│ (Concordium ID)  │             │ (off-chain)  │                      │ (smart contract) │    to borrower
└──────────────────┘             └──────────────┘                      └────────▲─────────┘
                                                                                │ deposits
                                                                          ┌─────┴─────┐
                                                                          │  Lenders  │
                                                                          └───────────┘
```

1. **Score.** The agency scores the borrower off-chain and issues a Web3 ID credential
   carrying a tier band to the borrower's wallet: tier 2 for good credit (up to
   100 CCD), tier 1 for fair credit (up to 50 CCD). Poor credit gets no credential,
   so the answer is simply no.
2. **Prove.** The verifier sends a one-time challenge. The borrower's wallet answers
   with a single zero-knowledge presentation covering two credentials:
   - from the **tier credential**: issued by the trusted agency, not revoked, tier ≥ N
   - from the **Concordium ID**: control of the borrowing account, and **age ≥ 18**,
     a range proof over the date of birth that never reveals the date

   Because both proofs come from one wallet in one presentation, a borrower can't pair
   their account with someone else's tier. The score, name, date of birth and
   documents never leave the wallet.
3. **Attest.** The verifier checks the proof and the credential's revocation status
   against the chain. It then signs a short-lived attestation:
   *this account, this tier, valid for a few minutes, single use*.
4. **Borrow.** The lending pool checks the ed25519 signature on-chain and releases up
   to the tier's limit.
5. **Repay.** The loan carries 5% flat interest and is paid back in equal
   installments over its term (see below). Paying early is always allowed. The
   interest goes to the lenders.


Concordium contracts can verify signatures but not zero-knowledge proofs, so the proof
is checked off-chain and the contract trusts only the verifier's key. The attestation
is bound to one pool, one account, one expiry and one nonce, so it can't be replayed,
forged, or used by anyone else.

## Privacy: no single party knows everything

| Party | Identity | Credit score | Loan activity |
|---|---|---|---|
| Identity provider | Yes | No | No |
| Credit agency | Yes | Yes | **Defaults only** |
| Lenders | No | Tier band only | Yes |
| Public chain | No | No | Pseudonymous |

Compromise any one row and the full picture still doesn't assemble. Two rules keep
it that way:

- **The credit agency stays out of the loan flow.** It scores, issues a credential and
  stops: no callbacks, no repayment feed. Otherwise one company would hold identity,
  score *and* borrowing history, which is just a traditional credit bureau with
  extra steps. The single exception is a loan that defaults, and every such report
  matches a public default event on-chain.
- **The attestation carries the tier, never the credential ID.** Everything in a
  contract call is public. The credential ID would let the agency, which knows whose
  credential it is, rebuild anyone's borrowing history from the chain.

## Loan terms

The testnet pool runs on a compressed clock so a whole loan can be demonstrated:

| Term | Testnet value |
|---|---|
| Limits | Good credit (tier 2): 100 CCD. Fair credit (tier 1): 50 CCD. Poor: no loan |
| Interest | 5% flat on the principal: borrow 100, pay back 105 |
| Length | 90 days |
| Installments | One every 6 hours: 360 in all, about 0.29 CCD each on a 100 CCD loan |
| Late fees | None |
| Default | When the oldest unpaid installment is one day overdue |

Each installment is 1/360 of the total due. The borrower can pay any amount at any
time: one installment, everything that's overdue, or the whole loan. Paying ahead
moves the schedule forward. Every term is an `init` parameter, so a real pool would
use monthly installments and a longer default window.

**Lenders** get pool shares. A deposit buys shares at the current pool value (CCD in
the pool plus principal lent out). Interest paid back raises that value, so it is
shared among the lenders in proportion to their shares. A lender can withdraw
whatever is not currently lent out.

## When a borrower doesn't repay

Missed installments show up as arrears. Paying the arrears puts the loan back on
schedule, and nothing ever reaches the credit agency.

**Default.** Once the oldest unpaid installment is a day overdue, anyone can call
`markDefault` on the loan. The pool logs a public `Defaulted` event with the account,
the amount still owed and the attestation nonce. The verifier is the only party that can link that nonce
to a tier credential, because it checked the borrower's proof. It reports that one
credential and the amount to the credit agency, which then:

- **revokes the tier credential**, so the borrower's tier is zero at every pool that
  uses the agency, and a fresh account doesn't help, because the agency is the one
  party that links accounts to the person
- **marks the default on the borrower's credit score**
- **refers the debt for collection**, which recovers it off-chain. Recovered money is
  repaid into the loan on-chain, and the loan then closes. On testnet the agency
  records the referral; in production the platform runs collections (see below)

Because the report only ever follows a public `Defaulted` event, anyone can audit
that the verifier reported genuine defaults and nothing else. Loans repaid on time,
or caught up in time, never leave the protocol.

## Who does what: the platform is the bank, the agency is the bureau

| Party | Role | Comparable to |
|---|---|---|
| **P2P Finance** (platform operator, runs the pool verifier agent #1756) | Sets the loan terms, runs the platform, approves loans through its verifier, chases defaults | A bank, except it lends its customers' money, not its own |
| **P2P Credit Agency** (agent #1755) | Scores borrowers and issues the tier credential. Nothing else | A credit bureau |
| **Lenders** | Customers who earn the interest | Depositors |
| **Borrowers** | Customers who get loans against their identity and credit tier | Borrowers |
| **Lending pool** (contract `13259,0`) | Holds the money and enforces the terms. Code anyone can read, so nobody has to trust a person for it | The vault and the rulebook |

The contract is trusted because its code is public. The two agents are trusted because
a business-verified company is answerable for each one, shown by its Agent Registry
badge. The verifier needs that accountability because the contract cannot check a
zero-knowledge presentation itself: it releases funds only against the verifier's
signature, so the verifier is the gatekeeper of the pool's money.

**Terms are fixed per pool.** Interest, length and schedule are set when a pool is
created and cannot change under a borrower. New terms mean a new pool. Only the
borrowing limits and the verifier key can be updated, by the platform as pool admin.

**Collections (production).** The platform never learns who its borrowers are; it sees
zero-knowledge proofs only. On a default, and only then, the agency, which knows the
borrower from the credit check, gives the platform the borrower's identity for
collection. Borrowers agree to this in the loan terms. Concordium's identity
disclosure process (identity provider plus anonymity revokers, under a legal order)
is the backstop.

**Protecting lenders (production).** Today a default is carried by the lenders. In
production a reserve fund, or insurance, financed from a slice of the interest, covers
defaults first, so lenders are protected by verified borrowers, credit consequences,
collections and the reserve.

## Roadmap after the hackathon

Built and live on testnet: the pool contract, zero-knowledge borrower and lender
checks, the credit agency, automatic default handling, both agents registered with
badges, and the website.

Next:

1. **Reserve fund or insurance** for defaults, financed from interest
2. **Collections by the platform**, with the identity handover on default described above
3. **Protocol-Level Locks** for x402 payments that hold funds until delivery, once Concordium releases them
4. **Stablecoin loans** using Concordium Protocol-Level Tokens instead of CCD
5. **Repayment credentials**: a borrower can choose to present a good repayment record
   to get a better tier, without the agency watching the chain
6. **Mainnet**, with the agency and platform operating as registered companies

## Why Concordium

Remove the identity layer and this product doesn't exist. There's no version of it
that runs on a chain alone. Lenders also get two independent assurances instead of one:

- *A verified human is behind this account*: from a regulated identity provider. The
  agency isn't involved and can't forge it.
- *That human is creditworthy to tier N*: from the agency.

So a dishonest agency can't invent borrowers and drain the pool. Fabricating a
borrower would take two unrelated organisations colluding, one of them regulated.

## Repository

| Path | What it is |
|---|---|
| [`contracts/p2p-lending`](contracts/p2p-lending) | Lending pool smart contract (Rust, `concordium-std` 11), with integration tests |
| [`services/verifier`](services/verifier) | Verifier service (Node, TypeScript): checks presentations, signs attestations, reports defaults |
| [`docs/`](docs) | Design documents: identity layer, Agent Registry, trust model, open questions |

### Build and test the contract

```bash
rustup target add wasm32v1-none
cargo install --locked cargo-concordium
cd contracts/p2p-lending
cargo concordium build --out concordium-out/module.wasm.v1
cargo test --release
```

### Run the verifier tests

```bash
cd services/verifier
npm install
npm test
```

The contract tests run the compiled wasm module on Concordium's contract-testing chain, with
real ed25519 attestations. They cover the full loan cycle, forged and tampered
attestations, replays, expiry, tier and liquidity limits, the installment schedule,
paying early, interest reaching lenders through shares, catching up, and default.

## Technical implementation

### Stack

| Layer | Technology |
|---|---|
| Lending pool contract | Rust, `concordium-std` 11, compiled to `wasm32v1-none` with `cargo-concordium` 5. Schema embedded in the module |
| Contract tests | `concordium-smart-contract-testing` 5 (runs the real wasm module), `ed25519-dalek` for signing attestations |
| Tier credentials | Web3 ID credentials in a CIS-4 credential registry contract, issued and revoked by the credit agency |
| Proof verification | Node.js / TypeScript service using `@concordium/web-sdk`'s Web3 ID verification (`getPublicData`, `verifyPresentation`). It checks the tier statement and the age ≥ 18 range proof in one presentation, then signs attestations with ed25519. Byte formats are pinned by vectors shared with the contract tests |
| Agents | Credit agency and pool verifier registered as CIS-8004 agents (#1755, #1756) with Agent Cards and badges, built from the hosted registry MCP server's unsigned payloads and signed on the Pi (`services/agency/scripts/agent.ts`) |
| Agent payments | x402 v2 with `@x402/core` and `@x402/concordium` 2.33.0: agency paywall (`services/agency/src/paywall.ts`), platform buyer with payee and price guards (`services/verifier/src/creditcheck.ts`), facilitator on its own account (`services/agency/src/facilitator-main.ts`) using Concordium sponsored transactions |
| Chain access | `@concordium/web-sdk` over Concordium's public gRPC endpoint (deploy, init, update, invoke) |
| Transaction signing | `@concordium/web-sdk` signing from the owner account. Registry tools return unsigned payloads by design |
| Borrower wallet | Concordium mobile wallet over WalletConnect, which holds the identity, the tier credential, and produces the proofs |

### Lending pool contract

| Entrypoint | Caller | Purpose |
|---|---|---|
| `deposit` | lender | Payable. Mints pool shares at the current pool value |
| `withdraw(Amount)` | lender | Burns the shares worth that amount. Limited by free liquidity |
| `borrow(BorrowParams)` | borrower | `{attestation, signature, amount}`. Releases funds, fixes the schedule |
| `repay` | borrower | Payable. Any amount up to what remains. Closes the loan when fully paid |
| `markDefault(AccountAddress)` | anyone | Once the oldest unpaid installment is `default_after` overdue. Logs `Defaulted` |
| `setVerifierKey`, `setTierLimits` | admin | Rotate the verifier key, adjust per-tier limits |
| `view`, `loanOf`, `loanStatus`, `depositOf` | anyone | Pool totals, the stored loan, the loan's schedule as of now (arrears, next installment), a lender's shares and their value |
| `borrowMessage(Attestation)` | anyone | The exact bytes the verifier must sign |

`borrow` runs its checks in this order, and any failure rejects the whole transaction:

1. The ed25519 signature is valid under the pool's verifier key.
2. The attestation hasn't expired.
3. The sender is the account named in the attestation.
4. The nonce has never been used.
5. The tier is eligible, and the amount is within that tier's limit.
6. The borrower has no loan already open.
7. The pool holds enough liquidity.

The signed message is `"P2PFinance/borrow/v1" ‖ pool contract address ‖ Attestation{borrower, tier, expiry, nonce}`.
The domain prefix and the contract address stop a signature from being reused for
another purpose or at another pool. Every state change logs an event (`Deposited`,
`Withdrawn`, `Borrowed`, `Repaid`, `Defaulted`), so the loan book can
be indexed straight from the chain.

### Schedule and default

`InitParams{verifier_key, tier_limits, term, installment_period, interest_bps, default_after}`.
A loan stores its principal, total due, amount repaid, start and period; everything
else is computed when asked, so nobody has to poke the contract every six hours.
Installment *k* is due at `start + k × period`, and the amount due after *k*
installments is `total_due × k / n`, rounded down (the last one is exact). A payment
counts as principal and interest in proportion, which keeps the pool's outstanding
principal exact. A defaulted loan stays open and can still be repaid, which is how
money recovered by collections comes back to the pool.

### Settlement asset

The pool settles in CCD. On Concordium, stablecoins are protocol-level tokens, and
contracts can't hold them yet. The contract's accounting is asset-agnostic, so moving
to a stablecoin once that support lands changes only the transfer calls.

## Built on

- [Concordium ID](https://docs.concordium.com/en/mainnet/learn/identity/index.html) and
  [Web3 ID](https://developers.concordium.com/en/mainnet/net/web3-id/index.html)
- CIS-8004 Agent Registry and the *Verified by Concordium* badge
- [`concordium-web3id`](https://github.com/Concordium/concordium-web3id) verifier
- [`concordium-rust-smart-contracts`](https://github.com/Concordium/concordium-rust-smart-contracts)
