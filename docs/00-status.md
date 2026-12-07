# Working status and build log

Internal working notes: dates, checklist, what is done and what is next. This was the
README until 28 Nov 2026, when the README became the product page.

Working folder for a peer-to-peer lending protocol built on Concordium's identity
layer, entered into the Concordium **Trusted Agents** hackathon run by Encode Club.

**Submissions close 9 December 2026, 23:59 UTC.** Judging 10–11 December.

**Submitted 7 December 2026** (Encode form: description, repo, video https://youtu.be/Csb17hCrNo8, CCDExplorer link, path to mainnet, live demo). Keep `scripts/dev-up.sh` services and Tailscale Funnel running on the Pi through judging.

---

## Handoff: state of play as of 22 November 2026

### What exists

Design and research only. **No code has been written yet.** This folder contains:

| File | What's in it |
|---|---|
| `CLAUDE.md` | Auto-loaded context: the idea, hard facts, the traps, the design rule |
| `docs/01-project.md` | The idea, the seven components, who-knows-what, the hard problems |
| `docs/02-identity.md` | How Concordium ID works, what's in an identity object, Web3 ID |
| `docs/03-agent-registry.md` | CIS-8004, CIS-8, the badge, the MCP server, repos |
| `docs/04-hackathon.md` | Rules, dates, submission requirements, judging, scope to 9 Dec |
| `docs/05-build-env.md` | What builds on this Pi and what doesn't, with commands |
| `docs/06-open-questions.md` | Six unresolved questions, one of which may change the architecture |
| `docs/07-demo-accounts.md` | Demo accounts, contracts, agents, website |
| `docs/08-knowledge.md` | Plain-language knowledge guide: the 15 steps, identity vs KYC, agents, business model, x402 |
| `docs/09-issues.md` | Issues hit during development and testing: symptom, cause, fix, lessons |
| `docs/10-testing.md` | Test report: 5 live testnet scenarios with screenshots, automated test coverage, x402 transactions |
| `SUBMISSION.md` | Hackathon submission write-up (description, links, Concordium features, go-live plan) |

A companion Claude Doc holds the same material with an architecture diagram:
<https://claude.ai/artifact/VNDCmxYvg3CthQf16557v1>

### What does not exist yet

- No Concordium testnet account, no identity, no testnet CCD
- No contracts, no agent registration, no credit agency service, no frontend

### Done

- **Checkpoint 1 filed 22 Nov 2026.** Project **P2P Finance** created on the Encode
  platform (`encodeclub.com/my-programmes/concordium-trusted-agents-hackathon`),
  attached to the challenge *"Make your Agents Accountable with Concordium"*. Solo
  team for now; join code is on the project page (expires 29 Nov, regenerable).
  The checkpoint had no submission requirements — creating the project was the
  whole of it. Next checkpoint is the final submission, 9 Dec 23:59 UTC.
- **Rust was already installed** (1.90, from earlier Solana/Anchor work).
  `wasm32-unknown-unknown` target added 22 Nov. **`cargo-concordium` 5.0.0
  installed** 22 Nov (`cargo install --locked cargo-concordium`, 13 min on the Pi,
  log in `logs/cargo-concordium-install.log`).
- Relaunch alias: `claude-concordium` in `~/.bashrc` (tmux session `concordium`).
- **Git repo** (branch `main`) pushed 28 Nov to **https://github.com/rchak007/p2p-finance** (public). Push as ai-agents111 (collaborator) via SSH host `github-agents`: remote `github-agents:rchak007/p2p-finance.git`.
- **Lending contract `contracts/p2p-lending` built and tested** 26 Nov: 44.8 KB
  module, 13/13 integration tests passing against the compiled wasm. It borrows
  against a verifier-signed tier attestation (see `docs/06-open-questions.md` Q1).
  The pool lends CCD because contracts can't hold PLT stablecoins yet (Q1b). Build
  and test commands: `contracts/p2p-lending/README.md`. Note that `concordium-std`
  11 targets **`wasm32v1-none`**, not `wasm32-unknown-unknown`.

---

## Do these first, in this order

1. ~~**Check whether Checkpoint 1 was filed.**~~ Done 22 Nov — see above.

2. **Resolve open question 1** (`docs/06-open-questions.md`): *can a Concordium
   smart contract verify a Web3 ID presentation on-chain, or must an off-chain
   verifier do it?* If it must be off-chain, the lending contract cannot check the
   tier proof itself — it needs a trusted off-chain verifier to authorise the draw,
   which adds a party to the trust model and weakens the "no single party knows
   everything" claim. **This could change the architecture, so settle it before
   writing contract code.** Ask at office hours, Tuesdays/Fridays 15:00 UTC.
   **Researched 22 Nov: off-chain.** Contracts have no host function for
   zero-knowledge proofs. Use `web3id-verifier` plus a signed attestation the
   contract checks with ed25519. Full answer in `docs/06-open-questions.md`.
   Office hours only need to confirm it.

3. **Set up the toolchain** (`docs/05-build-env.md`). The `cargo-concordium` build
   is a cold Rust compile on 4 ARM cores — budget 30–45 minutes, once. Start it in
   the background and do other work.

4. **Get a testnet identity and account** using the Concordium mobile wallet, then
   fund it from the testnet faucet.

5. **Then build, in the order given by the scope checklist** in
   `docs/04-hackathon.md`. That checklist is deliberately short. Seventeen days is
   not enough for a full lending protocol plus a credit bureau plus agent plumbing.

---

## The shape of the demo that has to work

```
borrower wallet ──(ZK proof: real human + tier B)──► lending contract ──► USDC out
       ▲                                                   │
       │ tier credential                                   │ check_badge, verify issuer
       │                                                   ▼
credit agency (registered CIS-8004 agent, paid per query via x402)
```

Seven steps, end to end — full checklist in `docs/04-hackathon.md`:

1. Borrower has a Concordium testnet account; `check_badge` confirms a verified human
2. Credit agency registered as a CIS-8004 agent with an Agent Card and working badge
3. Agency answers a credit query paid through x402
4. Agency issues a tier credential to the borrower's wallet
5. Borrower presents a zero-knowledge proof of tier — never the score
6. Lending contract verifies badge plus tier proof, then releases USDC
7. **Default path: agency revokes, borrower's tier drops to zero across every lender**

Step 7 is the one that makes the demo an argument rather than a slideshow. If
there is no answer to *"what happens when they don't repay"*, the premise is theatre.

---

## Two things to be honest about in the submission

Judges will raise both. Name them before they do.

- **Identity is not recourse.** Knowing the borrower is real does not get the money
  back — disclosure needs two court orders in two jurisdictions, and nobody does
  that over a defaulted $500 loan. Enforcement here is credential-based and
  reputational: the agency revokes. Say so.
- **The credit bureau is mocked.** Real credit data means decades of history plus
  regulated access (in the US, the Fair Credit Reporting Act governs who may even
  furnish or pull a file). Mock it for the hackathon and state plainly that it is
  mocked.

Full treatment in `docs/01-project.md`, "The hard problems".

---

## Design decisions log

- **28 Nov 2026: borrowers must prove age ≥ 18.** Added to the Prove step. It is a
  Concordium ID range proof over `dob`, in the same verifiable presentation as the tier
  statement. The verifier checks it, and the contract is unchanged. Reason: loans to
  minors are unenforceable in most jurisdictions, and the proof reveals nothing beyond
  "adult". A possible follow-up is a country-of-residence set-membership proof for
  licensing (not adopted yet).

- **28 Nov 2026: late fees, then default reporting.** User decided consumer-loan style
  enforcement. Each 30-day late period (max 3) adds `late_fee_bps` (500 = 5%) of the
  principal; repayments clear fees first; fees go to an operator reserve
  (`withdrawFees`). After month 3, anyone calls `markDefault` → public `Defaulted`
  event carrying the attestation nonce (also now in `Loan` and `Borrowed`). The
  verifier keeps a private nonce → credential record and reports only defaulted ones;
  the agency revokes, dings the score, and refers to collections. Resolves Q1c.
  Contract: 18 tests pass. Rebuild: `cargo concordium build --out concordium-out/module.wasm.v1 && cargo test --release`.

- **28 Nov 2026: verifier service built** (`services/verifier`). Node 22 runs the
  TypeScript directly (type stripping), so there's no build step. Only dependency:
  `@concordium/web-sdk` 12.1.0.
  - It uses the SDK's `getPublicData` and `verifyPresentation` instead of the Rust
    `web3id-verifier` service.
  - It uses the original Web3 ID presentation format, not `VerifiablePresentationV1`:
    V1 only covers account and identity claims, not CIS-4 credentials, so it can't
    prove the tier and age ≥ 18 together.
  - Testnet identity providers are 0, 1, 3, 4 and 5.
  - Nonces are kept under 2^53 so they stay safe as JSON numbers.
  - Byte vectors are shared with `contracts/p2p-lending/tests/vectors.rs`.
  - The private nonce → credential record is deleted on repay, on expiry, or after a
    default is reported.
  - 17 tests. Run `cd services/verifier && npm test && npm run typecheck`.
  - Open: who calls `markDefault`? Right now it's anyone (a lender, the operator);
    the verifier holds no CCD account.

- **4 Dec 2026: tier credential registry live on testnet at `13227,0`.**
  - Agency1 (`42q3Jgov…vhnLBg`, Test IDP Business = identity provider **2**) is the
    issuer.
  - The registry is an instance of Concordium's deployed credential-registry module
    `9630530e…` (nothing compiled).
  - The schema and metadata are served from `credentials/` through GitHub raw URLs,
    with no hash, so they can be edited later.
  - The issuer key that signs credential commitments is separate from the account key.
  - Address and keys:
    - address in `services/agency/registry.json`
    - account keys in `keys/agency1.{key,address,wallet.json}`
    - issuer key in `keys/agency1-issuer.json`
    - all git-ignored
  - The TypeScript SDK cannot sign Web3 ID credentials (holder side only), so the agency
    uses Concordium's Rust `web3id-issuer`. It is built from `vendor/concordium-web3id`,
    which pins Rust 1.85.
  - Rebuild: `cargo build --release --locked -p web3id-issuer`.

### 2026-12-04: lending pool live on testnet
- Operator1 (`4762fPMt…qorG`, Test IDP Business) key in `keys/operator1.*`, verified on chain.
- Verifier key generated: `keys/verifier.key`, public `b0dc6d67…df35`.
- Module `b4b72ceb…ae60` deployed, pool **`13257,0`** created by `services/verifier/scripts/deploy-pool.ts`
  (tier limits 100/500/1000 CCD, 30d, 5% late fee). Record: `contracts/p2p-lending/deployment.testnet.json`.
  - Gotcha: web-sdk wants `{version, source}` (strip the 8-byte header of the `.v1` file) for both
    `DeployModule` and `getEmbeddedModuleSchema` (async). Module ref = sha256 of the whole `.v1` file.
- Verifier `.env` points at pool 13257,0 and registry 13227,0; startup `borrowMessage` check passes.
  IdPs set to 0–5 (testnet listing omitted 2, yet Agency1/Operator1 are on IdP 2).
- Credential issuer run: `vendor/concordium-web3id/target/release/web3id-issuer --node https://grpc.testnet.concordium.com:20000
  --registry "<13227,0>" --wallet keys/agency1.wallet.json --issuer-key keys/agency1-issuer.json --network testnet --listen-address 127.0.0.1:8090`

### 2026-12-04: installment loans, pool redeployed as 13259,0
- User's new terms: good credit 100 CCD (tier 2), fair 50 CCD (tier 1), poor = no credential.
  5% flat interest, 90 days, installment every 6h (360), no late fees.
- Contract rewritten: `InitParams{verifier_key, tier_limits, term, installment_period, interest_bps, default_after}`,
  lender shares (interest goes to lenders), `loanStatus` view (arrears, next installment), default when the
  oldest unpaid installment is `default_after` (1d) overdue. Late fees and `withdrawFees` removed.
  22 contract tests + 17 verifier tests pass; loan byte vector re-pinned (new `Loan` layout, 54 bytes).
- Module `aa170339…29e2`, pool **`13259,0`**. Verifier `.env`: POOL_CONTRACT=13259,0, MAX_TIER=2.
- Pool `13257,0` retired (never funded).

### 2026-12-04: agency service, default keeper, website
- `services/agency`: `/apply/start` + `/apply` (wallet signMessage proves account ownership; mock bureau in
  `data/bureau.json`, set with `node scripts/bureau.ts set <acct> <score> <label>`: 700+ good/tier 2, 620+ fair/tier 1),
  `/issue` (single-use token → web3id-issuer `v0/issue`), `/reports/default` (verifier-signed; checks Defaulted
  on-chain; revokes credential via CIS-4, −200 score, collections referral in `data/collections.jsonl`). 6 tests.
- Verifier: keeper (`KEEPER_ACCOUNT=operator1`) calls `markDefault` when a watched loan is in default; reports go to
  the agency (`AGENCY_REPORT_URL`). Read endpoints `/pool`, `/loan/:acct`, `/position/:acct`, `/schema`. 18 tests.
- `web/`: Vite + React + Browser Wallet. Lend (deposit/withdraw), Borrow (credit check → add credential → prove →
  borrow), loan panel (schedule, pay overdue/next/off, mark default).
- Run everything: `scripts/dev-up.sh` (HOST=Tailscale IP), stop: `scripts/dev-down.sh`. Logs in `logs/`.
  Website at http://100.77.66.80:5173 from any tailnet device.
- Borrower1 seeded at score 780 (good).

### 2026-12-04: Vercel, lender 18+ check, agents registered
- Backends public via Tailscale Funnel (user ran `sudo tailscale funnel --bg --set-path /verifier http://127.0.0.1:8787`
  and `/agency` → 8788; off: `sudo tailscale funnel --https=443 off`). Funnel strips the path prefix.
- Website on Vercel: `cd web && npx vercel deploy --prod --yes` (login on the Pi as rchak007). Backend URLs in
  `web/.env.production` (git-ignored by `.env*`). https://p2p-finance-green.vercel.app
- Lender check: verifier `POST /lender/challenge` + `/lender/verify` (one Concordium ID, accepted IdP, age >= 18,
  nothing stored). Lend tab requires it before Deposit (UI gate; the contract still accepts any account).
- Agents: `node services/agency/scripts/agent.ts register <acct>` (build_register from the hosted MCP server, signed
  locally), cards built with `build_agent_card`, saved verbatim in `services/agent-cards/*.json` and served at
  `/agent-card.json` by each service, pinned with `agent.ts set-uri`. #1755 agency (Agency1), #1756 verifier
  (Operator1). `check_badge`: badge_valid true, all checks pass.
  Gotcha: the card is hashed byte for byte. Editing a card file breaks the badge until `set-uri` pins the new hash.
  Gotcha (hit 5 Dec): the web3id-issuer reads Agency1's nonce once at startup. Any other Agency1 transaction
  (`agent.ts`) makes credential issuing fail with "Duplicate nonce" (500 "Could not submit transaction") until
  the issuer is restarted.
- Web: "Who you're dealing with" panel (`web/src/agents.ts`): Concordium badge verdict + own card hash + pinned owner
  + owner's IdP via gRPC-web. `requireAgent()` gates credit check, credential add, lender proof and borrow proof.
- `dev-up.sh` now records the service's own pid (exec), so `dev-down.sh` stops the right process.

### 2026-12-05: x402 credit-check payments (agent-to-agent settlement)
- `@x402/core` + `@x402/concordium` 2.33.0 (pinned; same web-sdk 12.1.0). Testnet is protocol 10 (sponsored txs).
- Facilitator: `services/agency/src/facilitator-main.ts`, 127.0.0.1:8791, account Facilitator1 (keys/facilitator1.*).
  The scheme requires the sponsor to be neither payer nor payee, hence a third account.
- Agency: `/apply` answers 402 (5 CCD to Agency1) when `FACILITATOR_URL` is set; verify → run check → settle; no
  settle if the check errors. Verifier: `POST /credit-check` (`AGENCY_URL`, payer `CREDIT_CHECK_PAYER=operator1`,
  pinned payee Agency1, spend cap 5 CCD). Website step 1 goes through the verifier and shows the payment link.
- Smoke test: `node services/agency/scripts/x402-smoke.ts facilitator1` (declined "no_file", still paid). First
  settlement `6fe45e46…d553`, 7.4 s. Sponsor fee about 6.8 CCD per payment on testnet.
- Agency Agent Card v1.1.0 advertises the x402 price; re-pinned (`set-uri`), badge valid.
