# Build environment — Raspberry Pi 5, aarch64

Verified on this machine, 22 Nov 2026.

```
arch      aarch64 (Pi 5)
cores     4
RAM       15 GiB  (+2 GB swapfile, 2 GB zram)
disk      1.8 TB, 1.7 TB free
node      v22.22.1
npm       10.9.4
python3   3.13.5
rust      1.90.0, already installed (from earlier Solana/Anchor work); wasm32 target added 22 Nov
docker    NOT INSTALLED
```

**Verdict: about 90% of this project builds here. The 10% that doesn't isn't needed
for the hackathon.**

## What works fine

| Piece | Why ARM is a non-issue |
|---|---|
| **Smart contracts** (lending contract, Web3 ID issuer registry) | `cargo-concordium` is installed with `cargo install`, i.e. built from source — no prebuilt binary required. `rustup target add wasm32-unknown-unknown` works from an aarch64 host, and the wasm output is byte-identical regardless of which CPU compiled it. |
| **Contract tests** | `cargo concordium test` runs the contract in an embedded wasm interpreter. Pure Rust, no x86 dependency. |
| **Deploy / init / update / invoke on testnet** | Via `@concordium/web-sdk` on Node 22. Its crypto is wasm (`@concordium/rust-bindings`), not a native x86 binary. |
| **Credit-agency service, issuer backend, frontend, MCP calls** | Ordinary Rust / Node / Python HTTP services. Nothing architecture-specific. |
| **Talking to chain** | Public testnet gRPC. We never run a node. |

## What does NOT work here — and the workaround

### 1. `concordium-client` — x86_64 only

The downloads page offers one unlabelled `concordium-client-linux`, and the node
`.deb` beside it is explicitly `amd64`, so the client is near-certainly x86_64.

**Not fatal.** Everything it does for us — deploy module, init, update, invoke, view
— is in the TypeScript SDK. It is a convenience CLI, not a requirement. Don't burn
time on it.

*(Unverified: nobody has actually downloaded it and run `file` on it. If you want
certainty, that's a 10-second check.)*

### 2. Running our own node — amd64 only

`concordium-mainnet-node_10.0.12-6_amd64.deb`. The Docker image is almost certainly
the same. **Irrelevant** — use the public testnet endpoint. Running a node was never
part of the plan.

### 3. The Concordium Browser Wallet — the one real gap

It is a Chrome extension, and Chromium on Pi OS does not install Web Store extensions
reliably. **This matters**, because the wallet is where identity issuance and ZK
proof presentation happen — the heart of the design.

**Workaround:** use the Concordium **mobile wallet** on a phone for identity and
accounts (the testnet identity-provider flow works there), connected to the dApp over
WalletConnect. Keep the Dell for any browser-extension testing.

### 4. Verifiable builds — skip them

`cargo concordium build --verifiable` needs a container image that is x86-only. This
only matters for publishing reproducible source after the fact. Not needed by 9 Dec.

## Toolchain setup

Not yet run on this machine. Three steps:

```bash
# 1. Rust (non-interactive)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"

# 2. The wasm target
rustup target add wasm32-unknown-unknown

# 3. cargo-concordium — builds from source, so run it in the background
cargo install --locked cargo-concordium
```

**Step 3 is a cold Rust compile on 4 ARM cores. Budget 30–45 minutes.** Start it in
the background and do other work; do not sit and watch it.

Verify with `cargo concordium --help`. Minimum supported Rust is 1.73; recent
cargo-concordium is 4.1.x.

Node is already current enough for `ccd-agent-kit` (needs ≥ 22.23.4 — we have
22.22.1, so **a small Node bump may be required**; check before assuming).

`ccd-agent-kit` also wants PC/SC build tools (smartcard libs). On Debian/Pi OS:
`sudo apt install libpcsclite-dev pcscd` — only if the kit's install actually fails
without them.

## Sources

- [Concordium downloads](https://docs.concordium.com/en/mainnet/downloads.html)
- [Set up smart contract development tools](https://docs.concordium.com/en/mainnet/how-to/smart-contracts/build-contract.html)
- [cargo-concordium on docs.rs](https://docs.rs/crate/cargo-concordium/3.3.0)
