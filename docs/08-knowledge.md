# Knowledge guide: how P2P Finance works

A plain-language guide to the concepts behind this project, collected from our
working sessions. Start with part 1 for the overview, then read any part on its own.
New questions and answers get added at the end.

---

## 1. What we built, step by step

1. **Designed the idea:** peer-to-peer lending where the borrower's verified identity
   and credit tier take the place of collateral, and lenders stay anonymous.
2. **Set up the identity layer:** every borrower and lender account sits on a
   Concordium ID, a real person checked by an identity provider.
3. **Created the credit credential system:** an on-chain credential registry
   (`13227,0`) where the credit agency issues a "credit tier" credential into the
   borrower's wallet, carrying only the tier band, never the score.
4. **Wrote the lending pool smart contract:** it holds lenders' CCD, issues them pool
   shares, and releases loans only against a signed approval from the verifier.
5. **Added the loan rules:** good credit up to 100 CCD, fair up to 50, 5% flat
   interest, 90 days, 360 payments every 6 hours, no late fees, and default after a
   day overdue. Deployed as pool `13259,0`.
6. **Built the verifier service:** it checks the borrower's zero-knowledge proof
   ("tier ≥ N and 18+") off-chain and signs the approval the contract requires.
7. **Built the credit agency service:** the borrower proves the account is theirs by
   signing, the agency checks their credit file, and on approval issues the tier
   credential.
8. **Automated defaults:** the verifier marks overdue loans "Defaulted" on-chain and
   reports only those to the agency. The agency then revokes the credential, lowers
   the credit score and records a collections referral.
9. **Built the website:** wallet connection, a Lend tab (deposit and withdraw) and a
   Borrow tab (credit check → add credential → prove and borrow → pay installments).
10. **Put it online:** the website on Vercel
    (https://p2p-finance-green.vercel.app), and the Pi's two services made public
    through Tailscale Funnel.
11. **Added the lender identity check:** lenders prove "verified person, 18+" with a
    zero-knowledge proof before depositing.
12. **Registered two agents on Concordium's Agent Registry:** the Credit Agency
    (#1755) and the Pool Verifier (#1756), each with a public Agent Card and a valid
    badge, owned by business-verified accounts.
13. **Added the "Who you're dealing with" panel:** your browser checks both agents'
    badges itself, and the site refuses to contact an agent that fails.
14. **Built agent-to-agent payment (x402):** the platform pays the credit agency 5 CCD
    per credit check, with a separate facilitator account paying the network fee and
    settling it on-chain.
15. **Documented the business model and roadmap:** the platform is the bank, the
    agency is the bureau. Built and planned parts are clearly marked.

---

## 2. Identity on Concordium vs. KYC in a centralized system

**Question:** In a centralized system, like a brokerage, I do KYC, attach my license,
and they approve my account. Is Concordium the same: someone verifies me and then
Concordium gives me an ID saying I have an identity?

**Answer:** Yes, that's the right way to think about it, with one correction and a
few important differences.

**The correction: Concordium doesn't verify you itself.** Just like a broker hires a
KYC company, Concordium approves third-party **identity providers**: licensed
identity-verification companies. You show them your passport or license and a
selfie, they check it, and they issue you a digital **identity**. On testnet, "Test
IDP (Personal)" and "Test IDP (Business)" are fake providers that approve everyone
instantly. That's why creating Lender1 and Borrower1 was so quick. On mainnet it's
real verification.

**What's the same:** someone trustworthy checks your documents once and vouches that
you're a real person.

**What's different:**

| | Centralized (e.g. a brokerage) | Concordium |
|---|---|---|
| **Who keeps your details** | The broker stores your passport copy, and so does every other company you sign up with | The identity sits in **your wallet**. The provider keeps its own regulated record, but apps never receive your documents |
| **Reuse** | Every new service makes you do KYC again | Verify once. Every account you create carries proof that a verified person is behind it |
| **What an app learns** | Everything you uploaded | Only what you choose to prove, e.g. "over 18" or "lives in the EU", via zero-knowledge proofs, with no name or birth date |
| **On the blockchain** | n/a | Your account shows only an address. Your name is not on-chain |
| **If something goes wrong** | The company already knows who you are | Private by default, but with a **legal order** the provider plus independent "anonymity revokers" can reveal who owns an account. Nobody can do it alone |

The last row is the key idea: **private by default, accountable when legally
required.** A normal blockchain gives you privacy but no accountability. A bank
gives you accountability but no privacy. Concordium gives both.

**How our project uses it:**
- **Lenders:** prove "verified person, 18+". The pool never learns who they are.
- **Borrowers:** prove the same, plus their credit tier. The pool learns only
  "tier 2, adult".
- **Agents:** the Credit Agency's and Pool Verifier's owners are verified by the
  **business** identity provider, which is like a company's KYC.
- **Collections after a default:** the legal disclosure route in the last row is
  the backstop for finding a borrower who disappears.

**Our credit agency is a second layer on top.** The identity provider says "this is
a real person". Our agency then adds "and this person's credit is good", which is
something a centralized system would get from Equifax.

---

## 3. Does depositing verify the lender's identity?

**Question:** If a lender clicks Deposit, does that verify their identity?

**Answer:** On Concordium, **every account is created from a verified identity**.
When Lender1 was made in the wallet, an identity provider checked the ID first, and
the account is tied to that identity on-chain. An account can't exist without one.
The pool also only takes deposits from accounts (it rejects deposits from other
smart contracts), so whoever deposits always has a Concordium ID behind them.

So the lender rule, "only needs an identity", is already enforced by Concordium
itself, without the pool seeing any personal details. That's also why lenders stay
anonymous: the pool sees only an account address.

We still added an explicit **"Verify identity (18+)"** step on the Lend tab
(step 11 above). The wallet produces a zero-knowledge proof that a verified person
aged 18 or over is behind the account; the verifier checks it; then Deposit unlocks.
It reveals nothing else. Note: this check runs on the website and verifier, not
inside the contract, which is acceptable because every account already has an
identity.

Borrowers prove more: "credit tier ≥ N" and "18+", together, in one zero-knowledge
proof.

---

## 4. The pool is code; why is the verifier an agent?

**Question:** The credit agency obviously needs to be an agent: it does KYC and
credit checks offline. But the pool operator is just the smart contract, code that
controls the pool. Why did we register it as an agent?

**Answer:** We didn't register the contract. Agent #1756 is a separate program that
runs on the Pi next to it.

| Piece | What it is | Who has to be trusted |
|---|---|---|
| **Lending pool** (contract `13259,0`) | Code on the chain. Holds the CCD and enforces the rules: limits, interest, schedule, default timing | Nobody. Anyone can read the code, and it can't be secretly changed |
| **Pool Verifier** (agent #1756) | A program on the Pi that holds a signing key and makes decisions | Whoever runs it, so it needs an accountable owner |
| **Credit Agency** (agent #1755) | A program on the Pi doing credit checks and issuing credentials | Same |

**Why the verifier is an agent:**
1. **The contract can't check a zero-knowledge proof itself.** Checking a borrower's
   identity and credit-tier proof is too heavy to do inside a Concordium contract. So
   the verifier checks the proof off-chain and signs a short approval, and the
   contract only checks that signature. Without the verifier's signature, the pool
   won't lend.
2. **That makes the verifier the gatekeeper for the pool's money.** If it were
   dishonest or hacked, it could approve someone who shouldn't get a loan. Lenders
   deserve to know who is answerable for it, and the badge shows that: a
   business-verified Concordium identity behind it.
3. **It takes actions that affect real people, on its own:** it marks loans as
   defaulted, reports defaults to the credit agency, and those reports cause a
   credential to be revoked and a mark on someone's credit file. Software acting on
   its own with consequences like that is what the registry means by an agent. It
   doesn't have to be an AI.

**One more reason:** Operator1 is also the pool's **admin**. The admin can change the
verifier key and the lending limits, so the same accountable company sits behind
those powers too.

**In short:** the contract is trusted because its code is public. The two agents are
trusted because a verified company is answerable for them.

---

## 5. The business model: the platform is the bank, the agency is the bureau

| Party | Role | Comparable to |
|---|---|---|
| **P2P Finance** (platform operator, runs the pool verifier #1756) | Sets the loan terms, runs the platform, approves loans through its verifier, chases defaults | A bank, except it lends its customers' money, not its own |
| **P2P Credit Agency** (#1755) | Scores borrowers and issues the tier credential. Nothing else | A credit bureau (like Equifax) |
| **Lenders** | Customers who earn the interest | Depositors |
| **Borrowers** | Customers who get loans against their identity and credit tier | Borrowers |
| **Lending pool** (contract `13259,0`) | Holds the money and enforces the terms | The vault and the rulebook |

Key points:
- **Terms are fixed per pool.** Interest, length and schedule are set when a pool is
  created and cannot change under a borrower. New terms mean a new pool. Only the
  borrowing limits and the verifier key can be updated, by the platform as admin.
- **Collections (production plan).** The platform never learns who its borrowers
  are. On a default, and only then, the agency, which knows the borrower from the
  credit check, gives the platform the borrower's identity for collection. Borrowers
  agree to this in the loan terms. Concordium's legal identity disclosure (part 2) is
  the backstop.
- **Protecting lenders (production plan).** Today a default is carried by the
  lenders. In production a **reserve fund or insurance**, financed from a slice of
  the interest, covers defaults first.
- **The one design rule:** the agency stays out of the loan flow. It never sees
  repayments. The only disclosed exception is a loan marked Defaulted on-chain.

---

## 6. Agent-to-agent settlement and x402

**What it means:** software agents **paying each other automatically** for services,
with no human approving each payment.

**x402** is the standard protocol for this, named after the HTTP status code
`402 Payment Required`:
1. Agent A asks Agent B for a service.
2. B replies "402: pay 5 CCD to this address".
3. A signs the payment.
4. A **facilitator** checks it, pays the network fee, and submits it on-chain.
5. Once the payment is final, B delivers the result.

**Status on Concordium:** x402 is live (official package `@x402/concordium`, merged
into the x402 Foundation's repository in June 2026). **Protocol-Level Locks**, which
would hold funds until the other side delivers, are "coming soon" and not released.

**How we use it:** the **platform (Pool Verifier #1756) pays the Credit Agency
(#1755) 5 CCD for every credit check**, the way a bank pays a bureau per report. The
borrower pays nothing.

- The verifier checks the payment goes to the agency's owner account (Agency1) and
  is no more than 5 CCD before paying.
- **Facilitator1**, a third account, pays the network fee (about 6.8 CCD on
  testnet). x402 on Concordium requires the fee payer to be neither the payer nor
  the receiver.
- The agency only takes the payment if the check succeeds, so the platform never
  pays for an error.
- The website shows "The platform paid the Credit Agency 5 CCD for this check" with
  a link to the transaction.
- First payment on testnet:
  `6fe45e46ae1468d302b88355838a9c636f6c39fa716c1b5a3ee4c5971858d553`.

**Concordium's "Verified Agents" menu, and where we stand:**

| Concordium item | Status |
|---|---|
| **Agent Registry**: register and verify agents on-chain | ✅ Both agents registered; the website checks their badges live |
| **Agent Identity & Trust**: a verified human or enterprise behind every agent | ✅ Business-verified owners behind both agents |
| **Agent-to-Agent Settlement**: payments between agents | ✅ x402 credit-check payments. Protocol-Level Locks on the roadmap |

---

## 7. Accounts used in the demo

| Account | Role |
|---|---|
| Operator1 | The platform: pool admin, runs the verifier, pays for credit checks |
| Agency1 | The credit agency: issues credentials, receives credit-check payments |
| Facilitator1 | x402 facilitator: pays network fees for agent payments |
| Lender1 | A lender (customer) |
| Borrower1 | A borrower with good credit (up to 100 CCD) |
| Borrower2, Borrower3 | Planned: fair credit (50 CCD) and poor credit (declined) |

Addresses and contract numbers: [`07-demo-accounts.md`](07-demo-accounts.md).
