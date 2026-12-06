# Testnet demo accounts

Public addresses only. Keys for Agency1, Operator1 and the verifier live in the
git-ignored `keys/` folder on the Pi. Borrowers and lenders keep their own keys in
their Browser Wallets.

| Role | Address | Identity provider | Key on the Pi |
|---|---|---|---|
| Borrower1 (good credit, tier 2, up to 100 CCD) | `4Dg298sboyhgyXKcjMEb6HWhG5CHdFhrVFy3e2dAkbsAREAyu9` | 0, Test IDP (Personal) | no |
| Borrower2 (fair credit, tier 1, up to 50 CCD) | _not used in the hackathon demo_ | | no |
| Borrower3 (poor credit, score 540: declined, no credential, no loan) | `4f4ar16oe31gCbuD4j7DRnjs2otS8MNw7jQ8eGRWdMx5QCQakY` | | no |
| Lender1 | `39jp8q7Fy9fPMtGkKmK89CHZNC2mVxC3UczMcChNbfiRkPqXAW` | 0, Test IDP (Personal) | no |
| Agency1 (credit agency, credential issuer) | `42q3JgovhWPA5QNbgxEAzwwQz3uajQaXP5WqgqXKmuyWvhnLBg` | 2, Test IDP (Business) | yes |
| Facilitator1 (x402 facilitator, pays network fees as sponsor) | `3UqcfraAU9NeZg4XfSHW8dnQ1yAPckRiYMD32ViTuzhyd3itU6` | 2, Test IDP (Business) | yes |
| Operator1 (pool admin) | `4762fPMtqNVCikFzgXsWNERkSQYXWqi9FvbwGnoLg2hJH6qorG` | 2, Test IDP (Business) | yes |

## Contracts

| Contract | Address |
|---|---|
| Lending pool (`p2p-lending`) | `13259,0` (`13257,0` retired 4 Dec: old late-fee rules, never funded) |
| Tier credential registry (CIS-4) | `13227,0` |

## Agents (CIS-8004 Agent Registry `12802,0`)

| Agent | Token | Badge | Owner | Agent Card |
|---|---|---|---|---|
| P2P Credit Agency | 1755 | `JyP9Y289L4iAjXLjRALLU` | Agency1 | https://raspberrypi2.tailb9c5c8.ts.net/agency/agent-card.json |
| P2P Finance Pool Verifier | 1756 | `JyP9Y3DdG6D6ZeaatWkc6` | Operator1 | https://raspberrypi2.tailb9c5c8.ts.net/verifier/agent-card.json |

Check: `https://agent-registry-mcp.concordium.com/v1/check-badge/<badge>?network=testnet`

## Website

https://p2p-finance-green.vercel.app (Vercel, project `p2p-finance`). Backends on the Pi through Tailscale Funnel:
`https://raspberrypi2.tailb9c5c8.ts.net/verifier` and `/agency`.
