# Open questions

Six. **Resolve the first one before writing contract code — it could change the
architecture.**

Office hours are Tuesdays and Fridays, 15:00 UTC, from 24 Nov. That is the place to
ask 1 and 4.

---

### 1. Can a Concordium smart contract verify a Web3 ID presentation on-chain, or must an off-chain verifier do it?

**Why it matters:** the `concordium-web3id` repo ships verifier *services*, which
suggests verification is off-chain. If that is right, **the lending contract cannot
check the tier proof itself.** It would need a trusted off-chain verifier to
authorise the draw — which adds a party to the trust model and weakens the "no single
party knows everything" claim that the whole design rests on.

If verification must be off-chain, the honest options are:

- Accept the verifier as a named, disclosed fourth party and say so in the submission
- Have the verifier sign an attestation the contract checks, so the trust is at least
  explicit and auditable
- Make the verifier itself a registered agent with a badge, so lenders can check *it*

**Ask this at the first office hours.** Do not write the lending contract until it is
settled.

#### Answer (researched 22 Nov 2026, from source): off-chain. Confirm at office hours.

**A contract cannot verify a Web3 ID presentation.** The full list of crypto host
functions in `concordium-std` (`traits.rs`, `prims.rs` on `main`) is:
`verify_ed25519_signature`, `verify_ecdsa_secp256k1_signature`, `hash_sha2_256`,
`hash_sha3_256`, `hash_keccak_256`, plus `check_account_signature`. Web3 ID
presentations are zero-knowledge proofs over Pedersen commitments (range and
set-membership proofs), and there is no host function for any of that.

Concordium's own answer is an off-chain service: `concordium-web3id/services/web3id-verifier`
(also a TypeScript version, `web3id-verifier-ts`). One endpoint, `POST v0/verify`. It
fetches the credential from the chain, checks the proof and the revocation status,
and returns the verified statement plus a block hash and timestamp.

What a contract **can** do on-chain:
- **Read the CIS-4 credential registry.** The tier credential lives in a registry
  contract (reference implementation: `concordium-rust-smart-contracts/examples/credential-registry`).
  A contract can call it to check whether a given credential is Active or Revoked.
- **Read the sender's identity policies** (`ctx.policies()`, see
  `examples/transfer-policy-check`). This only exposes attributes the holder chose
  to reveal when the account was created, so it is no use for the tier. But every
  Concordium account is backed by an identity object anyway, so "the sender is a
  verified human" holds by construction.
- **Verify an ed25519 signature.** That makes the attestation pattern cheap.

**Design this implies (option 2 from the list above):**

```
borrower wallet ──presentation──► protocol verifier (web3id-verifier + signer)
                                        │ signs: {borrower account, tier, expiry, nonce}
                                        ▼
                     lending contract: verify_ed25519_signature(verifier key) → release USDC
```

- The verifier is run by **the protocol, never the credit agency**. Otherwise the
  agency sees every draw and the design rule breaks.
- The attestation carries **the tier only, not the credential ID**. Anything put in
  the contract call is public. If the credential ID were in it, the agency (which knows
  credential ID → person) could watch the chain and rebuild everyone's borrowing
  history. Revocation is checked by the verifier at verification time, so keep
  attestations short-lived (minutes) and bind them to the borrower's account
  plus a nonce.
- To strengthen it, register the verifier as a CIS-8004 agent too (option 3), so
  lenders can check its badge. That counts as another real use of the registry.

**New sub-question this raises:** what stops one tier credential being used to
draw from many pools at once? Capping that needs some per-credential linkage (a
nullifier or a per-credential counter held by the verifier), which pulls against
privacy. Ask at office hours whether Web3 ID supports anything like that. Otherwise
the verifier keeps a private per-credential counter and lenders have to trust it.

---

### 1b. Can a contract hold USDC? (found 26 Nov 2026: not yet)

Stablecoins on Concordium are Protocol-Level Tokens. `concordium-std` 11.0.0
(15 Oct 2026) has **no host functions for PLTs**, so a contract cannot hold or send
them. The demo pool lends **testnet CCD**. Ask at office hours whether contract PLT
support is on the roadmap. The mainnet plan needs either that, or a CIS-2 wrapped
stablecoin.

### 1c. Who tells the agency to revoke on default? (design tension, 26 Nov 2026)

The demo's step 7 says the agency revokes on default. The design rule says the agency
never sees loans. Both can't be fully true: somebody has to tell the agency *which
credential* defaulted. The only party that knows the credential → loan link is the
**verifier** (it saw the presentation).

Most honest option: the verifier keeps a private record (attestation nonce →
credential ID). **Only when a loan is overdue** does it report that one credential ID to
the agency, which revokes it. Repaid loans never reach the agency. That is a narrow,
disclosed exception ("the agency learns about defaults, never about loans"), and the
submission should state it in exactly those words. Decide before building the verifier.

**Decided 28 Nov 2026 (user):** consumer-loan style. Three 30-day late periods, each
with a late fee (5% of principal by default). Still unpaid after month 3 → default:
`markDefault` logs a public `Defaulted{borrower, nonce, ...}` event; the verifier maps
nonce → credential from its private record and reports credential + amount owed to the
agency, which revokes the credential, dings the credit score, and refers the debt to a
collections agency off-chain. Implemented in the contract (18 tests).

### 2. Can one person hold several Concordium IDs across different identity providers?

An identity provider's linking key catches re-registration with the same document at
*that* provider. Whether three providers means three identities is unconfirmed.

**Why it matters:** it directly determines whether a defaulter can start fresh. It is
material to the entire enforcement story in `01-project.md`, hard problem 1 — if the
answer is yes, "the credit agency is the linking point" only holds within one
provider's population.

---

### 3. Which credit data source is actually obtainable?

Not a technical question. It decides whether there is a business after the hackathon.

For the hackathon the bureau is mocked and declared as mocked. For mainnet this is
simultaneously the real moat and the real blocker — see `01-project.md`, hard
problem 2.

---

### 4. How production-ready is x402 on Concordium, and how does the sponsor account covering fees actually work?

The credit agency charging per assessment through x402 is one of the things that
makes the entry qualify. Worth knowing early whether it is solid or a demo-grade
preview. Also an office-hours question.

---

### 5. Protocol-level fields of the identity object

Validity window, and whether there is a cap on accounts per identity. Not in the
public attribute reference. Confirm in `concordium-base`.

---

### 6. Was Checkpoint 1 filed?

Due 22 Nov 2026 — project, team and idea. **Status unknown.** If it was missed, find
out from Encode whether late entry is possible *before* investing build time.
