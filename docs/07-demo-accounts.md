# Testnet demo accounts

Public addresses only. Keys for Agency1, Operator1 and the verifier live in the
git-ignored `keys/` folder on the Pi. Borrowers and lenders keep their own keys in
their Browser Wallets.

| Role | Address | Identity provider | Key on the Pi |
|---|---|---|---|
| Borrower1 (good credit, tier 2, up to 100 CCD) | `4Dg298sboyhgyXKcjMEb6HWhG5CHdFhrVFy3e2dAkbsAREAyu9` | 0, Test IDP (Personal) | no |
| Borrower2 (fair credit, tier 1, up to 50 CCD) | _not created yet_ | | no |
| Borrower3 (poor credit, no credential, no loan) | _not created yet_ | | no |
| Lender1 | `39jp8q7Fy9fPMtGkKmK89CHZNC2mVxC3UczMcChNbfiRkPqXAW` | 0, Test IDP (Personal) | no |
| Agency1 (credit agency, credential issuer) | `42q3JgovhWPA5QNbgxEAzwwQz3uajQaXP5WqgqXKmuyWvhnLBg` | 2, Test IDP (Business) | yes |
| Operator1 (pool admin) | `4762fPMtqNVCikFzgXsWNERkSQYXWqi9FvbwGnoLg2hJH6qorG` | 2, Test IDP (Business) | yes |

## Contracts

| Contract | Address |
|---|---|
| Lending pool (`p2p-lending`) | `13259,0` (`13257,0` retired 4 Dec: old late-fee rules, never funded) |
| Tier credential registry (CIS-4) | `13227,0` |
