# verifier: proof checking, attestations, default reports

The off-chain half of a borrow. It checks the borrower's zero-knowledge
presentation, signs the attestation the lending pool accepts, and is the only
party that can link a defaulted loan back to a tier credential.

Node 22 and TypeScript, run directly (Node strips types; no build step). One
runtime dependency: `@concordium/web-sdk`.

## Flow

```
frontend ──POST /challenge {tier}──────────────► verifier: random challenge + statements
frontend ──wallet: requestVerifiablePresentation(challenge, statements)──► presentation
frontend ──POST /attest {challenge, presentation}► verifier:
                                                   1. challenge known, unused, unexpired
                                                   2. every ZK proof verifies (web-sdk verifyPresentation)
                                                   3. answers this challenge
                                                   4. exactly one Concordium ID + one tier credential
                                                   5. tier credential from our CIS-4 registry; ID from an accepted IdP
                                                   6. both Active (not revoked / expired)
                                                   7. proved exactly the requested statements:
                                                      tier ≥ N, age ≥ 18
                                                   → signs Attestation{account, N, expiry, nonce}
frontend ──borrow(attestation, signature, amount) via wallet──► p2p-lending contract
```

The response contains the account, the tier, the expiry, the nonce and the
signature. It never contains the credential. The borrowing account is the one
whose Concordium ID made the proof, resolved on-chain from its credential ID.

## The private record, and defaults

For each attestation the verifier stores `nonce → {account, tier, credential}` in
`DATA_DIR/records.json` (mode 600). A watcher calls the pool's `loanOf` every
`WATCH_INTERVAL_SECONDS`:

| Pool says | Verifier does |
|---|---|
| Loan with this nonce, open | Keeps watching |
| No loan with this nonce, record was open | Repaid: **deletes the record** |
| Attestation expired unused (plus 10 min) | **Deletes the record** |
| Loan with this nonce, `defaulted` | Reports to the agency, then **deletes the record** |

So the link exists only while it might be needed. A report only ever follows a
public `Defaulted` event (`markDefault`, once the oldest unpaid installment is
`default_after` overdue), and it names
the pool and nonce, so the agency or anyone else can check it against the chain.

Reports are signed with the verifier key (`x-verifier-signature`, ed25519 over the
body) and POSTed to `AGENCY_REPORT_URL`. Without a URL they go to
`DATA_DIR/reports.jsonl`. Body:

```json
{ "type": "p2pfinance.default.v1", "pool": {"index": "…", "subindex": "0"},
  "borrower": "<account>", "nonce": "…", "tier": 2,
  "credential": { "registry": {"index": "…", "subindex": "0"}, "holder": "<holder public key>" },
  "principalMicroCcd": "…", "remainingMicroCcd": "…", "loanStart": "…", "reportedAt": "…" }
```

## HTTP API

| Route | Body | Returns |
|---|---|---|
| `GET /info` | | verifier public key, pool, registry, IdPs, max tier, min age |
| `POST /challenge` | `{tier}` | `{challenge, tier, statements, expiresAt}` |
| `POST /attest` | `{challenge, presentation}` | `{pool, attestation, signature, expiresAt}` |
| `GET /health` | | `{ok: true}` |

Errors are `{error, message}` with a 4xx status. `statements` is plain JSON: range
bounds of integer attributes are numbers, and contract addresses are
`{index, subindex}`. Convert them back (`BigInt`, `ContractAddress.create`) before
handing them to the wallet. `attestation` is already in the contract's schema JSON for
`BorrowParams`; add `amount`.

## Run

```bash
npm install
node scripts/keygen.ts            # writes verifier.key (mode 600), prints the public key
cp .env.example .env              # set POOL_CONTRACT, TIER_REGISTRY
npm start
```

On startup it calls the pool's `borrowMessage` view and refuses to run if the
contract's signed-message bytes differ from its own.

The public key from `keygen` goes into the pool's `InitParams.verifier_key` (or
`setVerifierKey`). `verifier.key`, `.env` and `data/` are git-ignored. The key file and
`records.json` are the two secrets this service holds.

## Test

```bash
npm test          # 17 tests, node:test
npm run typecheck
```

- `vectors.test.ts`: byte vectors shared with `contracts/p2p-lending/tests/vectors.rs`
  (signed message, `loanOf` encoding, ed25519 key derivation).
- `attest.test.ts`: the attestation policy, with every rule broken one at a time.
- `watcher.test.ts`: record lifecycle, the default report, retry on failure.
- `server.test.ts`: the HTTP layer.

The ZK proof check itself is the SDK's `verifyPresentation`, behind the `Chain`
interface, and faked in tests. End-to-end with a real wallet needs the pool and the
tier registry on testnet.
