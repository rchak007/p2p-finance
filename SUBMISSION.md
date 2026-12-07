# P2P Finance: hackathon submission

**Concordium Trusted Agents Hackathon (Encode Club), December 2026**

> Lending backed by identity, not collateral. Every borrower is a verified human, every lender stays
> private, and the credit score never leaves the borrower's wallet.

| | |
|---|---|
| **Live website** | https://p2p-finance-green.vercel.app (Concordium testnet; needs the Concordium Browser Wallet) |
| **Repository** | https://github.com/rchak007/p2p-finance |
| **Demo video** | https://youtu.be/Csb17hCrNo8 (2:26) |
| **Lending pool on CCDExplorer** | [contract `13259,0`](https://ccdexplorer.io/testnet/instance/13259/0) |
| **x402 agent-to-agent payment** | [`06b8662f…401f`](https://ccdexplorer.io/testnet/transaction/06b8662f71eba90dc62965f6729379069836f5424768917c57b078119a65401f): the platform's agent pays the credit agency's agent 5 CCD for a credit check |
| **Registered agents** | P2P Credit Agency #1755 (badge `JyP9Y289L4iAjXLjRALLU`), P2P Finance Pool Verifier #1756 (badge `JyP9Y3DdG6D6ZeaatWkc6`), Agent Registry `12802,0` |
| **Every transaction** | [On-chain record](#on-chain-record-ccdexplorer) below: 16 transactions, all on CCDExplorer |
| **Test report** | [`docs/10-testing.md`](docs/10-testing.md): 5 live scenarios with 41 screenshots, plus 50 automated tests |

## On-chain record (CCDExplorer)

Every step of the demo, as it happened on Concordium testnet. Click any hash to open it on
[CCDExplorer](https://ccdexplorer.io/testnet).

| Step | Time (UTC) | Signed by | What happened | Transaction |
|---|---|---|---|---|
| **Agents and contracts** | 4 Dec 22:46 | Operator1 | Deploy the lending module and create the pool `13259,0` | [`c92cc9af`](https://ccdexplorer.io/testnet/transaction/c92cc9afcf8f896720461373eb4dbc9efb1f7516c3b76a26ed87b654208f97bb) |
|  | 4 Dec 02:19 | Agency1 | Create the tier credential registry `13227,0` (CIS-4) | [`d0722e3a`](https://ccdexplorer.io/testnet/transaction/d0722e3ada9fd8a28c709c2ebd29f01b9c80b16e3155b18957fe669b2047e412) |
|  | 5 Dec 00:31 | Agency1 | Register the credit agency as agent #1755 (`CIS-8004.register`) | [`eb1dfa73`](https://ccdexplorer.io/testnet/transaction/eb1dfa73fc1d93c1df74b61ac26bbdad76aca0069ae94d937af04f629b80d30d) |
|  | 5 Dec 00:36 | Agency1 | Anchor its Agent Card (`setAgentURI`, SHA-256) | [`d6dee7d9`](https://ccdexplorer.io/testnet/transaction/d6dee7d95511d30fa58d279a63037855721fcac0e83ef952b07330798e4e02cd) |
|  | 5 Dec 00:33 | Operator1 | Register the pool verifier as agent #1756 (`CIS-8004.register`) | [`cf9d3934`](https://ccdexplorer.io/testnet/transaction/cf9d39340edefeaeb11633dead150c640f8b88fb5761d52342570f469ddcd287) |
|  | 5 Dec 00:38 | Operator1 | Anchor its Agent Card (`setAgentURI`, SHA-256) | [`77366dc9`](https://ccdexplorer.io/testnet/transaction/77366dc9e0dd8bbaf20fa262c3ede543f8307c0a925d12a38b4ce25437b01f42) |
| **x402 agent payments** | 5 Dec 16:21 | Operator1 → Agency1 | 5 CCD for a credit check (first paid check, server-side) | [`6fe45e46`](https://ccdexplorer.io/testnet/transaction/6fe45e46ae1468d302b88355838a9c636f6c39fa716c1b5a3ee4c5971858d553) |
|  | 5 Dec 22:59 | Operator1 → Agency1 | 5 CCD, Borrower1 check 1 (approval later lost to [issue #1](docs/09-issues.md)) | [`3ef5a758`](https://ccdexplorer.io/testnet/transaction/3ef5a7586fd5b6344fe737d58298caaab9a7a767c886cc958fcc543d5eb6ac32) |
|  | 5 Dec 23:01 | Operator1 → Agency1 | 5 CCD, Borrower1 check 2 (also hit issue #1) | [`582d0f57`](https://ccdexplorer.io/testnet/transaction/582d0f5783d1caa31a370b1a25d927bd5359239be2701cfa647e78f04d85d36e) |
|  | 5 Dec 23:07 | Operator1 → Agency1 | 5 CCD, Borrower1 check 3, used for the credential | [`06b8662f`](https://ccdexplorer.io/testnet/transaction/06b8662f71eba90dc62965f6729379069836f5424768917c57b078119a65401f) |
|  | 6 Dec 19:31 | Operator1 → Agency1 | 5 CCD, Borrower3 check (declined, but the work was done, so it was paid) | [`1c44082e`](https://ccdexplorer.io/testnet/transaction/1c44082e287f070241bb42435b53adc2aadfe91daa5b2ca5428d13402d8c0179) |
| **Credentials** | 5 Dec 23:07 | Agency1 | Issue Borrower1's tier credential (`registerCredential` on `13227,0`) | [`3e34a633`](https://ccdexplorer.io/testnet/transaction/3e34a63378c9100b70a2897b1a16a086ec4629eeee91809db4d3777f40038ce9) |
| **Lending** | 5 Dec 22:53 | Lender1 | Deposit 100 CCD (after a ZK proof of 18+) | [`8a2ca95d`](https://ccdexplorer.io/testnet/transaction/8a2ca95d6eb475e9106998997fc4333dd76d36f1e1dee5b7023bca4c05a03088) |
|  | 5 Dec 23:09 | Borrower1 | Borrow 100 CCD (after a ZK proof of tier ≥ 2 and 18+); the contract pays out | [`2e80aba4`](https://ccdexplorer.io/testnet/transaction/2e80aba4a9d910e130806fc77f84a8e36cb6e403672ce2ea38ce9d5affbc190b) |
|  | 5 Dec 23:15 | Lender1 | Withdraw lent-out funds: **rejected by the contract** (insufficient liquidity), as designed | [`683abe8f`](https://ccdexplorer.io/testnet/transaction/683abe8f8f1261b4e13ead9ffa3affb407b562352148f6fa31c641ccb166324c) |
|  | 6 Dec 19:42 | Borrower1 | Repay 3 overdue installments, 0.875 CCD; interest goes to the lender | [`6f8e38f5`](https://ccdexplorer.io/testnet/transaction/6f8e38f5a65e3a370943dce1b73c16c3e3d0052c7bf50ee5eda17bb5a9d54040) |

On each x402 payment, the transaction shows the platform as sender and Facilitator1 as **sponsor**:
the facilitator pays the network fee and Agency1 receives exactly 5 CCD.

**Contracts:** lending pool [`13259,0`](https://ccdexplorer.io/testnet/instance/13259/0) ·
tier credential registry [`13227,0`](https://ccdexplorer.io/testnet/instance/13227/0) ·
CIS-8004 Agent Registry [`12802,0`](https://ccdexplorer.io/testnet/instance/12802/0)

**Accounts:**
[Lender1](https://ccdexplorer.io/testnet/account/20319) (lender)  ·
[Borrower1](https://ccdexplorer.io/testnet/account/20058) (borrower, good credit)  ·
[Borrower3](https://ccdexplorer.io/testnet/account/20437) (borrower, poor credit (declined))  ·
[Operator1](https://ccdexplorer.io/testnet/account/20312) (platform; owns agent #1756; pays for checks)  ·
[Agency1](https://ccdexplorer.io/testnet/account/20260) (credit agency; owns agent #1755; receives 5 CCD per check)  ·
[Facilitator1](https://ccdexplorer.io/testnet/account/20371) (x402 facilitator; sponsors each payment's fee)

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

### Phase 1: a pilot with real partners

- **A licensed credit agency** runs the credit agency agent. It scores borrowers from real credit
  data and issues the tier credential. It never sees loan history, and machines pay it per check
  over x402, which gives it a new line of revenue.
- **Small banks or credit unions as pool verifiers.** Each bank runs its own verifier agent,
  registered on the mainnet Agent Registry (`10082,0`) under its business-verified Concordium ID.
  The bank sets the terms, approves loans and runs collections, just as it does today.
- **Why banks join:** they reach new lenders beyond their own depositors.
  - Every borrower is a verified person with a real credit tier, and defaults have real
    consequences. That gives lenders the confidence to fund the pool.
  - The bank can pay lenders more than a normal deposit rate and still lend to borrowers at a
    competitive rate, because it has no branches and fewer middle costs.
- **Lender protection:** a reserve fund, financed from a slice of the interest, covers defaults
  first. On default only, the agency hands the borrower's identity to the bank for collection,
  which the borrower agrees to in the loan terms. Concordium's identity disclosure process is the
  legal backstop.

### Phase 2: an open platform for any bank

- **A marketplace, like Uber for lending.** Any bank or lender can plug in, run its own pool and
  verifier agent, and list its terms. Borrowers and lenders meet directly, and rates move with
  supply and demand instead of being fixed by one institution.
- **Banks become the trusted medium** (verification, terms, collections), not the holder of all
  the money. Lenders choose pools by bank, rate and risk tier. Borrowers carry one reusable
  credential to any participating bank.
- **Every participant is checked on-chain:** banks and agencies by their Agent Registry badge,
  borrowers and lenders by Concordium ID, all in zero knowledge.

### What is left to build

1. **Port to mainnet.** The contract and services port unchanged, because module references are
   identical across networks.
2. **A real credit data feed** from the partner agency, in place of the demo score file.
3. **Multi-bank support:** a pool and verifier per bank, with the agency accepting default reports
   from each registered bank verifier. Today it trusts one verifier and one pool.
4. **Stablecoin loans** using Protocol-Level Tokens, once contracts can hold them. The pool's
   accounting is asset-agnostic.
5. **Protocol-Level Locks for x402**, holding the payment until the check is delivered, once
   Concordium releases them.
6. **Repayment credentials:** a borrower can choose to present a good repayment record for a
   better tier, without the agency watching the chain.
7. **Real-world terms:** monthly installments and a longer default window (every term is already
   an `init` parameter), plus a security audit of the contract.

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
