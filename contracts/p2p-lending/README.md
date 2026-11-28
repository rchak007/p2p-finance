# p2p-lending: the lending pool contract

Lenders deposit CCD. Borrowers draw a loan by presenting a **tier attestation**
signed by the protocol's off-chain verifier. No collateral.

## Why an attestation, not the proof

Concordium contracts cannot verify Web3 ID zero-knowledge proofs. The only crypto
host functions are ed25519, secp256k1 and three hash functions. So:

```
borrower wallet ──Web3 ID presentation──► verifier service (off-chain, run by the protocol)
                                               │ checks proof + revocation via web3id-verifier
                                               │ signs Attestation{borrower, tier, expiry, nonce}
                                               ▼
                              p2p-lending.borrow ── verify_ed25519_signature ──► CCD to borrower
```

Signed bytes = `"P2PFinance/borrow/v1" ‖ contract address ‖ serialized Attestation`.
Call the `borrowMessage` view to get them. **Never build them by hand.**

## Entrypoints

| Name | Who | What |
|---|---|---|
| `init` | admin | `InitParams{verifier_key, tier_limits, loan_duration}` |
| `deposit` | lender | payable, adds to the lender's deposit |
| `withdraw(Amount)` | lender | up to their deposit and the pool's free liquidity |
| `borrow(BorrowParams)` | borrower | `{attestation, signature, amount}` |
| `repay` | borrower | payable, partial or full, no overpaying |
| `setVerifierKey`, `setTierLimits` | admin | settings |
| `view`, `loanOf`, `depositOf`, `borrowMessage` | anyone | read-only |

`borrow` checks, in order: valid signature for this contract → not expired → sender is
`attestation.borrower` → nonce unused → tier ≥ 1 and amount ≤ that tier's limit →
no loan already open → pool has the liquidity.

## Privacy rules kept in code

- The attestation holds the **tier only, never the credential ID.** Contract calls are
  public, and the agency knows credential → person.
- No callback to the credit agency. An unpaid loan simply stays on-chain past `due`.

## Deliberate hackathon simplifications

CCD, not USDC (contracts can't hold protocol-level tokens yet). No interest. One open
loan per account. Default losses aren't shared out among lenders: withdrawals are
simply capped by the liquidity that's left.

## Build and test (on the Pi)

```bash
. ~/.cargo/env
rustup target add wasm32v1-none                 # concordium-std 11 target (once)
cargo concordium build --out concordium-out/module.wasm.v1    # schema embedded by default
cargo test --release                            # integration tests load the .wasm above
```

Rebuild the wasm before `cargo test`. The tests run the compiled module, not the Rust
source.
