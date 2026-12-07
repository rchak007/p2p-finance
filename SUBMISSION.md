# P2P Finance: hackathon submission

**Concordium Trusted Agents Hackathon (Encode Club), December 2026**

> Lending backed by identity, not collateral. Every borrower is a verified human, every lender stays
> private, and the credit score never leaves the borrower's wallet.

| | |
|---|---|
| **Live website** | https://p2p-finance-green.vercel.app (Concordium testnet; needs the Concordium Browser Wallet) |
| **Repository** | https://github.com/rchak007/p2p-finance |
| **Demo video** | _link to be added_ (3 minutes) |
| **Lending pool on CCDScan** | [contract `13259,0`](https://testnet.ccdscan.io/?dcount=1&dentity=contract&dcontractAddressIndex=13259&dcontractAddressSubIndex=0) |
| **x402 agent-to-agent payment** | [`06b8662f…401f`](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=06b8662f71eba90dc62965f6729379069836f5424768917c57b078119a65401f): the platform's agent pays the credit agency's agent 5 CCD for a credit check |
| **Registered agents** | P2P Credit Agency #1755 (badge `JyP9Y289L4iAjXLjRALLU`), P2P Finance Pool Verifier #1756 (badge `JyP9Y3DdG6D6ZeaatWkc6`), Agent Registry `12802,0` |
| **Test report** | [`docs/10-testing.md`](docs/10-testing.md): 5 live scenarios with 41 screenshots, plus 50 automated tests |

---

## The problem

DeFi lending demands 150% or more in collateral. A borrower is just an address that can disappear
and come back as a new one, so lenders have no choice. On-chain credit only serves people who
already have more money than they want to borrow, which is exactly the people who don't need a loan.

## The solution

On Concordium, **every account is backed by a verified identity**. P2P Finance uses that to lend
against **who you are and your credit tier**, not against a deposit:

1. **Credit check, paid agent to agent.**
   - The borrower signs a request in their wallet.
   - The platform's agent buys the check from the credit agency's agent for **5 CCD**, paid over
     **x402** on-chain. The borrower pays nothing, just as a bank pays the bureau for a credit report.
2. **Tier credential.** The agency puts a **Web3 ID credential** in the borrower's wallet carrying
   only a **tier band** (good = tier 2, fair = tier 1). It never carries the score. Poor credit gets
   no credential.
3. **Zero-knowledge proof.**
   - The borrower's wallet proves, in one presentation, *"tier ≥ 2"* from the agency's credential and
     *"aged 18+"* from their Concordium ID.
   - Nothing else is revealed: no name, no score, no birth date.
4. **Borrow.** The pool verifier checks the proof and signs a single-use attestation. The lending
   contract checks the signature on-chain and releases the loan.
5. **Lenders** deposit after their own ZK proof of 18+. They earn the interest and never learn who
   borrowed.
6. **Default.**
   - A loan whose oldest payment is a day overdue is marked `Defaulted`, publicly, on-chain.
   - Only then does the verifier report that one credential to the agency. The agency revokes it, so
     the borrower's tier is zero everywhere, and a new account doesn't help.
   - Loans repaid on time never reach the agency.

**Privacy: no single party knows everything.**

| Party | Knows who you are | Knows your score | Sees your loans |
|---|---|---|---|
| Identity provider | Yes | No | No |
| Credit agency | Yes | Yes | Defaults only |
| Lenders and platform | No | Tier band only | Yes |
| Public chain | No | No | Pseudonymous |

## How it uses Concordium (judging criterion 1)

| Concordium feature | How P2P Finance uses it |
|---|---|
| **Concordium ID** | Every borrower and lender is a verified person. ZK proof of age 18+ for both, with no personal data shared. |
| **Web3 ID credentials** | The agency issues the tier credential through a CIS-4 credential registry (`13227,0`). The wallet proves tier ≥ N in zero knowledge. The credential is revoked on default. |
| **CIS-8004 Agent Registry** | The credit agency and the pool verifier are registered agents (#1755, #1756) with Agent Cards anchored by SHA-256, each owned by a business-verified account. **The website checks both badges in the browser** before contacting either: active, card hash matches, expected owner, owner's identity provider. If a check fails, the site refuses to send that agent anything. |
| **Hosted MCP server** | Both agents were registered through Concordium's hosted Agent Registry MCP server: `build_register`, `build_agent_card` and `build_set_agent_uri` produce unsigned transactions, which we sign locally. At runtime, the website checks badges through the same service's REST API (`/v1/check-badge`). |
| **x402 payments** | The agency charges 5 CCD per credit check over x402 (`@x402/concordium`, exact scheme). The platform's agent pays automatically, with guards on payee and price. A separate facilitator account sponsors the transaction and settles it. This is agent-to-agent settlement, live on testnet. |
| **Smart contract** | Rust lending pool (`13259,0`): pool shares, a 5% flat-interest installment schedule, attestation checks on-chain (ed25519, bound to pool, account, expiry and nonce), arrears, and default. |

## Does the core flow work end to end? (judging criterion 3)

**Yes, on live testnet with real wallets.** The full report is in [`docs/10-testing.md`](docs/10-testing.md).

| Scenario | Result |
|---|---|
| Lender proves 18+ in ZK, deposits 100 CCD | ✅ |
| Borrower1: x402-paid credit check → tier-2 credential → ZK proof → borrows 100 CCD | ✅ |
| Lender tries to withdraw lent-out funds → refused by the contract on-chain | ✅ |
| Borrower3 (poor credit) → declined, no credential, no loan | ✅ |
| Borrower1 falls 3 payments behind → pays arrears → back on schedule; interest raises the lender's share value | ✅ |
| Automated tests: contract 22, verifier 22, agency 6 | ✅ 50/50 |

We also kept an honest record of what went wrong during testing, in [`docs/09-issues.md`](docs/09-issues.md).

## Real problem, real users (judging criterion 4)

- **Borrowers:** people with income and a reputation but no spare capital, which is exactly who
  over-collateralised DeFi shuts out.
- **Lenders:** yield backed by verified identity and real credit consequences, without learning or
  storing anyone's personal data.
- **Credit agencies:** a privacy-preserving way to sell their scoring on-chain, paid per check by
  machines, without ever seeing the borrower's loan history.

The roles are familiar from traditional finance. **The platform is the bank:** it sets terms,
approves loans through its verifier and runs collections. **The agency is the bureau:** it scores
and issues credentials, nothing more.

## Known limitations

- **The credit bureau is mocked.** The agency scores borrowers from a demo file, not real credit data.
  Real credit data needs years of history and regulated access: in the US, the Fair Credit Reporting
  Act governs who may provide or pull a credit file. Everything around the score (the credential,
  the zero-knowledge proofs, the x402 payment, revocation) is real.
- **Identity is not recourse.** Knowing the borrower is a real person doesn't get the money back.
  Concordium's identity disclosure needs a legal order, and nobody goes to court over a small
  defaulted loan. Enforcement here is the credential and reputation: a defaulter's tier is revoked
  everywhere the agency is trusted, and a new account doesn't help. Lenders still carry default
  risk, which is why a reserve fund is the first item in the plan below.
- **Loans are in CCD**, because Concordium contracts can't hold stablecoins (Protocol-Level Tokens)
  yet.
- **Testnet clock.** Payments fall due every 6 hours and a loan defaults after 1 day, so a full
  loan can be demonstrated.

## Plan for going live (judging criterion 2)

1. **Companies and agents on mainnet.** The agency and platform operate as registered companies with
   business-verified Concordium IDs, and register their agents on the mainnet Agent Registry
   (`10082,0`). The contract and services port unchanged: module references are identical across
   networks.
2. **A real credit source.** The agency connects to a licensed credit bureau or open-banking data in
   place of the demo score file.
3. **Stablecoin loans** using Concordium Protocol-Level Tokens, once contracts can hold them. The
   pool's accounting is asset-agnostic.
4. **Lender protection:** a reserve fund or insurance, financed from a slice of the interest, covers
   defaults first.
5. **Collections by the platform.** On default only, the agency hands the borrower's identity to the
   platform for collection, which the borrower agrees to in the loan terms. Concordium's identity
   disclosure process is the legal backstop.
6. **Protocol-Level Locks for x402**, holding the payment until the check is delivered, once
   Concordium releases them.
7. **Repayment credentials:** a borrower can choose to present a good repayment record for a
   better tier, without the agency watching the chain.
8. **Real-world terms:** monthly installments and a longer default window. Every term is already
   an `init` parameter.

## Architecture

```
 Borrower wallet ──sign──► Website ──► Pool verifier (agent #1756) ──x402: 5 CCD──► Credit agency (agent #1755)
   (Concordium ID,             │              │                                        │ issues tier credential
    tier credential)           │              │ checks ZK proof, signs attestation      ▼ (Web3 ID, CIS-4 13227,0)
        │  ZK proof ───────────┘              ▼
        └──────── borrow / repay ──────► Lending pool contract 13259,0 ◄──── deposits ──── Lenders (ZK 18+)
```

| Component | Tech |
|---|---|
| Lending pool | Rust, `concordium-std` |
| Pool verifier (agent #1756) | TypeScript, Concordium Web3 ID verifier, `@x402/core` client |
| Credit agency (agent #1755) | TypeScript, Concordium `web3id-issuer`, x402 paywall |
| x402 facilitator | TypeScript, `@x402/concordium` facilitator |
| Website | React + Vite, Concordium Browser Wallet, hosted on Vercel |

More detail: the [README](README.md), and the plain-language
[knowledge guide](docs/08-knowledge.md), which covers each design decision as a question and answer.
