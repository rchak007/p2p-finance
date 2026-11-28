# Agent Registry, the badge, and the MCP server

Everything needed to register the credit agency as an agent and have a lender verify it.

## Contracts

| | CIS-8004 Agent Registry | CIS-8 External Key Registry |
|---|---|---|
| **Testnet** | `12802,0` | `12801,0` |
| **Mainnet** | `10082,0` | `10081,0` |
| Purpose | Agent NFT, Agent Card anchor, the badge | Proves a Concordium account controls an Ethereum or Solana key |

**Module references are identical across both networks**, so testnet work ports to
mainnet cleanly. Build on testnet throughout.

These addresses were read live from the hosted MCP server on 22 Nov 2026, not taken
from documentation. The testnet registry held 1,411 agents at that point, the oldest
dating to May 2026.

## What an agent is

An agent is an **NFT minted to an owner account** in the CIS-8004 registry.

- The **badge** is simply that NFT's CIS-2 token address. It is not a new token type.
- The **Agent Card** is a JSON document served over HTTPS, anchored on chain by its
  SHA-256 hash.
- The **`agent_wallet`** is a separate address used for payment routing, distinct
  from the owner account.

## What the badge actually proves, and how to check it

A verifier:

1. Reads the badge string for contract and token id
2. **Confirms the contract is a registry it trusts**
3. Calls `agent_of` and requires status `Active`
4. Fetches the Agent Card and checks its SHA-256 hash matches the on-chain anchor
5. Optionally checks external keys linked through CIS-8

It proves *"an Active agent whose owner is a verified Concordium account"* and reveals
nothing about who that owner is.

Note step 2. Trust in a registry is a policy decision the verifier makes, exactly as
it is for a Web3 ID issuer. **The chain supplies integrity, never authority.**

## The hosted MCP server

```
https://agent-registry-mcp.concordium.com/mcp
```

Open and unauthenticated. 41 tools, all live on testnet, indexer connected. Point
Claude Code at it directly.

### Traps found in the tool schemas

1. **Every `build_*` tool returns an UNSIGNED payload.** The server holds no keys, by
   design. Signing and submission are always a separate explicit step — that is what
   `ccd-agent-kit`'s signer package is for. There is no path where the MCP server
   transacts on your behalf.

2. **`setAgentWallet` is not a simple setter.** It requires the new wallet's ed25519
   signature over a **162-byte canonical message** carrying a nonce and a deadline.
   Call `set_agent_wallet_canonical_bytes` to get the exact bytes, then sign those
   separately. Do not attempt to construct the message by hand.

3. **Transferring an agent NFT clears its `external_reference` and resets the agent
   wallet.** The CIS-8004 transfer hook does this deliberately. Anything depending on
   that linkage breaks on transfer.

## Repositories

| Repo | Use |
|---|---|
| [`ccd-agent-kit`](https://github.com/Concordium/ccd-agent-kit) | Operator toolkit: config, chain client, **signer**, identity manager. Needs Node ≥ 22.23.4 and PC/SC build tools |
| [`concordium-web3id`](https://github.com/Concordium/concordium-web3id) | Issuer and verifier services, worked examples, JSON schemas |
| [`concordium-node-sdk-js`](https://github.com/Concordium/concordium-node-sdk-js) | TypeScript SDK — also our deploy path, since `concordium-client` is x86-only |
| [`concordium-rust-smart-contracts`](https://github.com/Concordium/concordium-rust-smart-contracts) | Writing the lending contract |
| [`concordium-dapp-examples`](https://github.com/Concordium/concordium-dapp-examples) | Small worked dApps |

`ccd-agent-kit` was published 16 Nov 2026 and has almost no visibility — it is the
operator toolkit providing the signing path the MCP server deliberately lacks. Easy
to miss; do not.

## What is NOT available

**The CIS-8004 registry contract source is not public** anywhere in the 79-repo
Concordium GitHub organisation. There is no agent-registry repo, no x402 repo, no
MCP-server repo. The registry is a deployed contract plus a hosted service: you
integrate against it, you cannot read or fork its Rust.

Plan accordingly — behaviour has to be learned from the tool schemas and by probing
testnet, not by reading the implementation.

## x402

Agent-to-agent payments. This is how the credit agency charges per credit assessment.
Maturity on Concordium is unconfirmed — see open question 4 in `06-open-questions.md`,
including how the sponsor account covering fees actually works.

Protocol-Level Tokens are the mechanism for stablecoins on Concordium.
