# Concordium Trusted Agents hackathon — project context

Auto-loaded context for this repo. Read `docs/00-status.md` next (working status; `README.md` is the public product page), then the `docs/` file
relevant to what you are doing. Keep this file short; detail belongs in `docs/`.

## What is being built

A **peer-to-peer lending protocol** on Concordium where every borrower is a
verified human being and lenders stay anonymous. The collateral is identity and
reputation instead of deposited assets.

- Borrower holds a **Concordium ID** → proves a real legal person is behind the account.
- A **credit agency** (ours, registered as a CIS-8004 agent) scores the borrower
  off-chain and issues a **Web3 ID credential carrying a tier band, never the raw score**.
- **Lenders** supply USDC anonymously and learn nothing about who borrowed.
- The **lending contract** releases funds against a proof of tier, not a deposit.

Full reasoning: `docs/01-project.md`.

## Hard facts — do not re-derive these

| Thing | Value |
|---|---|
| Submissions close | **9 Dec 2026, 23:59 UTC** (judging 10–11 Dec) |
| Office hours | Tuesdays & Fridays 15:00 UTC, from 24 Nov 2026 |
| CIS-8004 Agent Registry | testnet `12802,0` · mainnet `10082,0` |
| CIS-8 External Key Registry | testnet `12801,0` · mainnet `10081,0` |
| Hosted MCP server | `https://agent-registry-mcp.concordium.com/mcp` — open, unauthenticated, 41 tools, live on testnet |
| Operator toolkit (signing) | `https://github.com/Concordium/ccd-agent-kit` |

Module references are identical across testnet and mainnet, so testnet work ports cleanly.

## Traps already discovered — do not rediscover them the hard way

1. **Every `build_*` MCP tool returns an UNSIGNED payload.** The MCP server holds
   no keys. Signing and submission are always a separate explicit step —
   that is what `ccd-agent-kit`'s signer package is for.
2. **`setAgentWallet` is not a simple setter.** It requires the new wallet's
   ed25519 signature over a 162-byte canonical message carrying a nonce and a
   deadline. Call `set_agent_wallet_canonical_bytes` to get the exact bytes, then
   sign those separately.
3. **Transferring an agent NFT clears its `external_reference` and resets the
   agent wallet.** The CIS-8004 transfer hook does this deliberately. Anything
   depending on that linkage breaks on transfer.
4. **The CIS-8004 registry contract source is not public** anywhere in the
   Concordium GitHub org. You integrate against the deployed contract and the
   hosted service; you cannot read or fork its Rust.

## The one design rule that must not be violated

**Keep the credit agency out of the loan flow, deliberately.** It scores, it
issues a credential, it stops. No callbacks, no repayment webhooks, no observing
which loans closed.

Feeding repayment history back to the agency obviously improves scoring — that is
how real credit bureaus work — but it hands one company identity, score *and*
complete borrowing history. At that point the architecture is Equifax with extra
steps and the entire privacy argument for the project evaporates. If repayment
signal is needed, the honest route is the borrower choosing to present a
repayment credential, not the agency watching the chain.

**One disclosed exception (decided 28 Nov 2026, timing revised 4 Dec):** a loan whose
oldest unpaid installment is `default_after` overdue (testnet: 1 day) is marked
`Defaulted` on-chain, and only then does the verifier report that one credential to
the agency (revoke, credit mark, collections).

**Roles (decided 5 Dec 2026):** the platform operator (runs the pool verifier) is
"the bank": sets terms, approves loans, runs collections. The agency is "the bureau":
scores and issues credentials only. Production plans, not built: collections move to
the platform (agency hands over identity on default only, borrower consents in loan
terms); a reserve fund or insurance covers defaults. User wants no big code changes
before the 9 Dec deadline; these are roadmap items in the README.

## Build environment: Raspberry Pi 5, aarch64

This machine is a Pi 5 (4 cores, 16 GB RAM, 1.7 TB free, Node 22, Python 3.13).
Most of the stack is fine here. Three things are not:

- **`concordium-client` is x86_64 only.** Use `@concordium/web-sdk` from Node for
  deploy / init / update / invoke instead. Do not waste time trying to run the CLI.
- **You cannot run a Concordium node** (amd64 `.deb` only). Use the public testnet
  gRPC endpoint. This is not a limitation in practice.
- **The Browser Wallet is a Chrome extension** and Pi OS Chromium cannot install
  it reliably. Use the Concordium **mobile wallet** for identity issuance and
  proof presentation, connected over WalletConnect.

Details and install commands: `docs/05-build-env.md`.

## Working preferences

- **Propose, don't scaffold.** Offer options; the user picks paths and approves installs.
- **Summarise a command in one line, then fire the tool call immediately** so the
  allow/deny buttons appear. One job per command.
- **Keep `docs/00-status.md` running** (the README is product-facing, no build diary) — record method, gotchas and rebuild commands as you go.
- Use Tailscale addresses (`100.x`) for ssh/scp, never LAN `192.168.x`.
- This folder is **unrelated to the GeniusAct project** in `../GeniusAct`. Do not
  mix them.
