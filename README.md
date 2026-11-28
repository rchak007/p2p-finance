![P2P Finance: identity-backed lending on Concordium](docs/images/banner.jpg)

# P2P Finance

**Undercollateralised peer-to-peer lending on Concordium.** Every borrower is a
verified human. Lenders stay anonymous. The collateral is identity plus a credit
tier proven in zero knowledge, not deposited assets.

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
| **Borrower** | A Concordium ID and a tier credential in their wallet | A zero-knowledge proof of their tier, nothing else |
| **Credit agency** | The borrower's score | Only a tier band (never the score), as a Web3 ID credential |
| **Lenders** | CCD in the pool | Nothing. No identity is needed to lend |
| **Lending pool** | The funds and the loan book | Loans are public but pseudonymous |

The credit agency is a **registered CIS-8004 agent** on Concordium's Agent Registry.
Its *Verified by Concordium* badge proves a real, accountable company operates it,
and lenders can check that on-chain without trusting anyone's word. Credit checks are
paid per query through **x402**.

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
   carrying a tier band (1, 2 or 3) to the borrower's wallet.
2. **Prove.** The borrower presents a zero-knowledge proof of their tier to the
   protocol's verifier. The score, name and documents never leave the wallet.
3. **Attest.** The verifier checks the proof and the credential's revocation status
   using Concordium's `web3id-verifier`. It then signs a short-lived attestation:
   *this account, this tier, valid for a few minutes, single use*.
4. **Borrow.** The lending pool checks the ed25519 signature on-chain and releases up
   to the tier's limit.
5. **Repay.** The borrower repays in full or in instalments, and the loan closes.

Concordium contracts can verify signatures but not zero-knowledge proofs, so the proof
is checked off-chain and the contract trusts only the verifier's key. The attestation
is bound to one pool, one account, one expiry and one nonce, so it can't be replayed,
forged, or used by anyone else.

## Privacy: no single party knows everything

| Party | Identity | Credit score | Loan activity |
|---|---|---|---|
| Identity provider | Yes | No | No |
| Credit agency | Yes | Yes | **No** |
| Lenders | No | Tier band only | Yes |
| Public chain | No | No | Pseudonymous |

Compromise any one row and the full picture still doesn't assemble. Two rules keep
it that way:

- **The credit agency stays out of the loan flow.** It scores, issues a credential and
  stops: no callbacks, no repayment feed. Otherwise one company would hold identity,
  score *and* borrowing history, which is just a traditional credit bureau with
  extra steps.
- **The attestation carries the tier, never the credential ID.** Everything in a
  contract call is public. The credential ID would let the agency, which knows whose
  credential it is, rebuild anyone's borrowing history from the chain.

## When a borrower doesn't repay

Identity isn't recourse. Unmasking a Concordium account takes court orders in two
jurisdictions, and nobody does that over a small loan. Enforcement here is
**credential-based and reputational**.

Only a default ever reaches the credit agency. The verifier reports the single
overdue credential, and the agency revokes it. From then on the borrower's tier is
zero **at every pool that uses that agency**, and opening a fresh account doesn't
help, because the agency is the one party that links accounts to the person. Repaid
loans never leave the protocol.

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
| [`docs/`](docs) | Design documents: identity layer, Agent Registry, trust model, open questions |

### Build and test the contract

```bash
rustup target add wasm32v1-none
cargo install --locked cargo-concordium
cd contracts/p2p-lending
cargo concordium build --out concordium-out/module.wasm.v1
cargo test --release
```

The tests run the compiled wasm module on Concordium's contract-testing chain, with
real ed25519 attestations. They cover the full loan cycle, forged and tampered
attestations, replays, expiry, tier limits and liquidity limits.

## Built on

- [Concordium ID](https://docs.concordium.com/en/mainnet/learn/identity/index.html) and
  [Web3 ID](https://developers.concordium.com/en/mainnet/net/web3-id/index.html)
- CIS-8004 Agent Registry and the *Verified by Concordium* badge
- [`concordium-web3id`](https://github.com/Concordium/concordium-web3id) verifier
- [`concordium-rust-smart-contracts`](https://github.com/Concordium/concordium-rust-smart-contracts)
