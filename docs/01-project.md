# The project

## The idea

A peer-to-peer lending protocol where every borrower is a verified human being and
lenders stay anonymous.

The collateral is identity and reputation rather than deposited assets. That is the
whole point: on-chain lending today demands 150% or more in collateral because the
borrower is an address that can vanish. Remove that constraint and the loan becomes
useful to the people who actually need one.

Four moving parts:

- **Borrowers** hold a Concordium ID, so a real person — checked by a regulated
  identity provider against a passport and a liveness scan — stands behind every loan.
- **A credit agency** scores the borrower off-chain and issues a credential carrying
  a borrowing *tier*, never the raw score.
- **Lenders** supply USDC. They need no identity to lend, and they learn nothing
  about who borrowed.
- **The lending contract** releases funds against a proof of tier, not against a deposit.

What a lender gets, that no other chain can offer: the assurance that the counterparty
is a real, identifiable person who cannot simply walk away and reappear as a fresh
address.

## Why this needs Concordium

Remove the identity layer and the product ceases to exist. That is the strongest
thing about the design.

Aave and Compound demand heavy overcollateralisation for one reason only: they cannot
identify a borrower. Every attempt at undercollateralised DeFi lending has had to
bolt identity on from outside — a centralised whitelist, an off-chain legal agreement,
a trusted underwriter holding the keys. Concordium is the only chain where identity
is a property of the account itself.

That matters for judging. The criterion is depth of use of Concordium identity, and
most entries will attach a badge to something that worked fine without one. This
cannot be unbundled: there is no version of the protocol that runs on Solana or
Ethereum alone.

It also matters commercially. The verification already happened, paid for by someone
else, before the protocol existed. You inherit a regulated KYC chain — document
capture, liveness biometrics, legal accountability — without building or licensing
any of it.

## The components

Seven pieces. Only three of them are ours to write (marked **bold**).

| Component | What it does | Where it lives | Who controls it |
|---|---|---|---|
| Borrower wallet + account | Holds the Concordium ID, produces zero-knowledge proofs | Concordium testnet | The borrower |
| Identity provider | Verified the passport and liveness, issued the identity object | Off-chain | Notabene / DTS / Global FinReg |
| **Credit agency agent** | Scores the borrower, issues a tier credential, sells assessments per query | Agent Registry + our service | Us, initially |
| **Web3 ID issuer contract** | Credential registry and revocation list for tier credentials | Concordium testnet | The credit agency |
| **Lending contract** | Holds the USDC pool, verifies proofs, releases and tracks loans | Concordium testnet | The protocol |
| Agent Registry (CIS-8004) | Mints the agent NFT, anchors the Agent Card, carries the badge | `12802,0` testnet | Concordium |
| CIS-8 external key registry | Links a Solana or Ethereum address, if settlement happens off-chain | `12801,0` testnet | Concordium |

The credit agency is the one that deserves attention, because it is simultaneously a
component and the business. Registering it as an agent is what connects this project
to the hackathon: it carries a badge proving a real company operates it, it is
discoverable over MCP, and it charges per credit check through x402. That turns
"trust my credit bureau" into "here is a bureau that proves it is a real entity and
never reveals your score" — a better product, not a compliance sticker.

**Optional eighth piece:** an underwriting agent that matches borrowers to lenders.
It would make the demo agent-to-agent rather than agent-to-contract, which is closer
to what the hackathon is showcasing. Treat it as a stretch goal.

## How the parts fit

```
            off-chain trust                            on-chain
  ┌───────────────────────────────┐    ┌──────────────────────────────────────┐
  │  identity provider            │    │  Agent Registry (CIS-8004) 12802,0   │
  │  (Notabene / DTS / FinReg)    │    │  Web3 ID issuer + revocation list    │
  │                               │    │  ┌────────────────────────────────┐  │
  │  credit agency ───────────────┼────┼─►│      LENDING CONTRACT          │  │
  └───────┬───────────────▲───────┘    │  └────────────▲──────────┬────────┘  │
          │               │            └───────────────┼──────────┼───────────┘
   tier   │               │ identity                   │          │
  credential             object,                 ZK proof:        │ USDC out
          │              once                 real human + tier   │
          ▼               │                            │          │
  ┌───────────────────────┴───────┐                    │     ┌────▼─────┐
  │       BORROWER WALLET         │────────────────────┘     │ LENDERS  │
  └───────────────────────────────┘                          │  (USDC)  │
                                                             └──────────┘
```

The borrower is the only party holding both credentials, and the only one who can
present them. **The credit agency never sees the loan. The lenders never see the
borrower.**

(A rendered version of this diagram is in the Claude Doc:
<https://claude.ai/artifact/VNDCmxYvg3CthQf16557v1>)

## Who knows what

The privacy claim is not that nobody knows anything. It is that **no single party
knows everything.**

| Party | Identity | Credit score | Loan activity |
|---|---|---|---|
| Identity provider | Yes | No | No |
| Credit agency | Yes | Yes | **No** |
| Lenders | No | Tier band only | Yes |
| Public chain | No | No | Pseudonymous |

The agency knowing who you are is acceptable precisely because it never sees what you
borrowed, from whom, or when. The lenders seeing loan history is acceptable because
they do not know whose it is. Compromise any one row and the full picture still does
not assemble.

### The design rule that follows

**Keep the credit agency out of the loan flow, deliberately.** It scores, it issues a
credential, it stops. No callbacks, no repayment webhooks, no observing which loans
closed.

This will be tempting to violate. Feeding repayment history back to the agency
obviously improves scoring — that is how real credit bureaus work. But it collapses
the third column into the second and hands one company identity, score and complete
borrowing history. At that point the architecture is Equifax with extra steps, and the
whole privacy argument for the project evaporates.

If repayment signal is needed later, the honest route is the borrower choosing to
present a repayment credential, not the agency watching the chain.

## The objection worth answering out loud

> *The credit agency already knows exactly who the borrower is — it has to, to pull a
> credit file. So what is the Concordium ID adding?*

It adds nothing to the borrower's privacy from the agency. That is a real limit, and
the design should not pretend otherwise.

What it adds is **lender independence from the agency**. Without it, every claim a
lender relies on comes from one source saying *trust me, this person is real and
creditworthy*. With it, those split into two claims from two unrelated parties:

- *A verified human is behind this account* — from a regulated identity provider,
  checkable directly by the lender with `check_badge`. The agency is not involved and
  cannot forge it.
- *That human is creditworthy to tier B* — from the agency.

Four consequences:

1. **The agency cannot invent borrowers.** If it were the sole identity source, a
   compromised or dishonest agency could conjure people, borrow against them and
   disappear with lender funds. Fabricating a borrower now needs two independent
   organisations to collude, one of them regulated and legally exposed.
2. **Lenders verify without permission.** `check_badge` is a chain read — no API call,
   no key, no relationship with the agency.
3. **It survives the agency.** If the agency fails, is breached or exit-scams, the
   personhood claim and the legal disclosure route through the Privacy Guardians both
   remain.
4. **Sybil resistance you cannot self-certify.** One document maps to one identity at
   an identity provider, behind a liveness check.

## The hard problems

Four, in order of how soon someone will raise them.

### 1. Identity is not recourse

Knowing the borrower is real does not get the money back. Concordium's disclosure
process needs two court orders — one in the Privacy Guardian's jurisdiction, one in
the identity provider's. Nobody is doing that over a defaulted $500 loan.

There is a sharper version. Accounts are deliberately unlinkable, so when a defaulter
returns with a fresh account, what stops them?

**The answer: the credit agency is the linking point.** It knows the real identity,
holds the score, and revokes the tier credential on default. Privacy holds against
lenders and the public; the agency sees through it. Enforcement is reputational and
credential-based, not legal.

This is the first question a judge will ask. Have the answer ready, and **make the
revocation visible in the demo.**

### 2. You are building a credit bureau

The smart contract is the easy part. Credit data means decades of history plus
regulated access — in the US, the Fair Credit Reporting Act governs who may even
furnish or pull a file. "I hire an agency" is carrying enormous weight in that sentence.

For the hackathon: mock it, and say plainly that it is mocked. For mainnet: this is
simultaneously the real moat and the real blocker.

### 3. Anti-money-laundering cuts both ways

"Lenders do not need to be real, they just supply USDC" is the weakest part of the
design. Anonymous capital entering a lending protocol is a textbook laundering route,
and regulators care about where money comes *from* at least as much as who borrowed it.

You may well need identity on both sides. Awkwardly, that means *more* Concordium — so
it strengthens the build even as it weakens the simplification.

### 4. Lending is a licensed activity

In most jurisdictions, originating loans requires a licence, and a pooled lender side
may read as a security. This is the "believable route to mainnet" criterion. Name it
explicitly in the submission rather than letting a judge discover it.
