# Test report

P2P Finance was tested in two ways:
- **Automated tests** run on every build.
- **A live end-to-end test** on Concordium testnet, 5–6 Dec 2026. It used the public website, real
  Concordium Browser Wallets with real (testnet) Concordium IDs, and the deployed contracts and agents.

Website: https://p2p-finance-green.vercel.app

## Summary

| # | Scenario | Who | Result |
|---|---|---|---|
| 1 | Lender proves 18+ in zero knowledge, then deposits | Lender1 | ✅ Pass |
| 2 | Credit check paid agent-to-agent over x402, tier credential issued, ZK proof, borrow | Borrower1 (good credit) | ✅ Pass, after one server fix ([issue #1](09-issues.md)) |
| 3 | Lender tries to withdraw money that is lent out | Lender1 | ✅ Pass: refused on-chain |
| 4 | Borrower with poor credit is declined | Borrower3 (score 540) | ✅ Pass |
| 5 | Loan falls behind, borrower pays the arrears, interest goes to the lender | Borrower1 | ✅ Pass |

| Automated suite | Tests | Result |
|---|---|---|
| Lending pool contract (`contracts/p2p-lending`, Rust) | 22 | ✅ all pass |
| Pool verifier (`services/verifier`, TypeScript) | 22 | ✅ all pass |
| Credit agency (`services/agency`, TypeScript) | 6 | ✅ all pass |

## Test accounts

All are testnet accounts with Concordium IDs from Concordium's test identity providers. Each user
ran in a separate browser profile with its own Browser Wallet, as different people would.

| Account | Role | Address |
|---|---|---|
| Lender1 | Lender | [`39jp8q…PqXAW`](https://testnet.ccdscan.io/?dcount=1&dentity=account&daddress=39jp8q7Fy9fPMtGkKmK89CHZNC2mVxC3UczMcChNbfiRkPqXAW) |
| Borrower1 | Borrower, good credit (score 780, tier 2) | [`4Dg298…Ayu9`](https://testnet.ccdscan.io/?dcount=1&dentity=account&daddress=4Dg298sboyhgyXKcjMEb6HWhG5CHdFhrVFy3e2dAkbsAREAyu9) |
| Borrower3 | Borrower, poor credit (score 540) | [`4f4ar1…QakY`](https://testnet.ccdscan.io/?dcount=1&dentity=account&daddress=4f4ar16oe31gCbuD4j7DRnjs2otS8MNw7jQ8eGRWdMx5QCQakY) |
| Operator1 | Platform; owns the pool verifier agent #1756; pays for credit checks | [`4762fP…6qorG`](https://testnet.ccdscan.io/?dcount=1&dentity=account&daddress=4762fPMtqNVCikFzgXsWNERkSQYXWqi9FvbwGnoLg2hJH6qorG) |
| Agency1 | Credit agency; owns agent #1755; receives the 5 CCD per check | [`42q3Jg…LBg`](https://testnet.ccdscan.io/?dcount=1&dentity=account&daddress=42q3JgovhWPA5QNbgxEAzwwQz3uajQaXP5WqgqXKmuyWvhnLBg) |
| Facilitator1 | x402 facilitator; sponsors (pays the fee for) each payment | [`3Uqcfr…3itU6`](https://testnet.ccdscan.io/?dcount=1&dentity=account&daddress=3UqcfraAU9NeZg4XfSHW8dnQ1yAPckRiYMD32ViTuzhyd3itU6) |

Lending pool contract: [`13259,0` on CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&dcontractAddressIndex=13259&dcontractAddressSubIndex=0)
(every deposit, borrow, repayment and the refused withdraw are listed there).

---

## 1. Lender verification and deposit

**Goal:** a lender can only deposit after proving, in zero knowledge, that a verified person aged 18
or over is behind the account. The pool learns nothing else.

| Step | Screenshot |
|---|---|
| Lender1 opens the site. The pool is empty. "Who you're dealing with" shows both agents verified: the browser checked their Agent Registry badges, card hashes and owners' identities. | ![](images/testing/1-lender-01.png) |
| The Lend tab: **Deposit is disabled** until the lender verifies their identity. | ![](images/testing/1-lender-02.png) |
| Clicking **Verify identity (18+)**: the site waits for the wallet. | ![](images/testing/1-lender-03.png) |

<p>
<img src="images/testing/1-lender-04.png" width="300" alt="Wallet: proof of identity request, date of birth before 2008-12-06">
<img src="images/testing/1-lender-05.png" width="260" alt="Wallet: proof successful">
</p>

The wallet asks for a **zero-knowledge proof** that the date of birth is before 6 Dec 2008, which
means "18 or over". The birth date itself is never shared. Approved, so the proof succeeded.

| Step | Screenshot |
|---|---|
| The site shows **"Identity verified · 18+"** and enables Deposit. | ![](images/testing/1-lender-06.png) |
| Depositing 100 CCD. | ![](images/testing/1-lender-07.png) |
| The wallet shows the contract call: `p2p-lending.deposit` on contract 13259, 100 CCD, from Lender1. (The "estimated fee" is the most the call could cost, at the energy limit. The real fee is much lower.) | ![](images/testing/1-lender-08.png) |
| **"Deposited 100 CCD."** Lender1 holds 100,000,000 pool shares worth 100 CCD. | ![](images/testing/1-lender-09.png) |

<img src="images/testing/1-lender-10.png" width="260" alt="Lender1 wallet balance after deposit">

Lender1's wallet after the deposit.

**Result: pass.** No deposit without a ZK proof of age. Lender1 revealed no name or birth date.

---

## 2. Borrower1: credit check, credential and borrow (good credit)

**Goal:** a borrower gets a credit check paid by the platform over x402, receives a tier credential
(never the score), proves the tier and age in zero knowledge, and borrows.

| Step | Screenshot |
|---|---|
| Borrower1 opens the site. Both agents are verified before anything is sent. | ![](images/testing/2-borrower1-01.png) |

<img src="images/testing/2-borrower1-02.png" width="280" alt="Wallet: connect account">

Borrower1 connects their wallet.

| Step | Screenshot |
|---|---|
| Step 1 of 3: the credit check. "The platform pays the agency for the check; you pay nothing." | ![](images/testing/2-borrower1-03.png) |
| Clicking **Check my credit**. | ![](images/testing/2-borrower1-04.png) |

<img src="images/testing/2-borrower1-05.png" width="300" alt="Wallet: sign the credit check request">

The wallet asks Borrower1 to **sign** the agency's request. This proves they own the account and
consent to the check. It is a signature, not a payment.

| Step | Screenshot |
|---|---|
| **Approved: good credit, up to 100 CCD.** The **x402** note: *the platform (agent #1756) paid the Credit Agency (agent #1755) 5 CCD for this check*, with a link to the payment on-chain. This is the agent-to-agent payment. | ![](images/testing/2-borrower1-06.png) |
| Step 2: **Add credential to wallet**. | ![](images/testing/2-borrower1-07.png) |

<img src="images/testing/2-borrower1-08.png" width="300" alt="Wallet: add Web3 ID credential, Credit tier 2">

The wallet offers a **Web3 ID credential: Credit Tier 2**. Only the tier band, never the score.

| Step | Screenshot |
|---|---|
| **Error found during testing:** *credential issuer answered 500: "Could not submit transaction."* Cause: the credential issuer's transaction counter (nonce) was out of date. Fixed by restarting the issuer, with no code change. Full write-up: [issue #1](09-issues.md). | ![](images/testing/2-borrower1-09.png) |
| After the fix and a fresh credit check: **"In your wallet (tier 2)"**. Step 3 opens. | ![](images/testing/2-borrower1-10.png) |
| Step 3: borrowing 100 CCD. | ![](images/testing/2-borrower1-11.png) |

<p>
<img src="images/testing/2-borrower1-12.png" width="280" alt="Wallet: ZK proof credit tier between 2 and 3">
<img src="images/testing/2-borrower1-13.png" width="270" alt="Wallet: ZK proof date of birth before 2008-12-06">
<img src="images/testing/2-borrower1-14.png" width="285" alt="Wallet: borrow transaction with signed attestation">
</p>

One zero-knowledge presentation from one wallet covering two credentials:
- **from the agency's credential:** credit tier between 2 and 3, so tier ≥ 2
- **from the Concordium ID:** born before 6 Dec 2008, so 18 or over

The pool verifier checks the presentation and signs a short-lived **attestation** (borrower, tier 2,
expiry, single-use nonce). The wallet then sends it to the contract, which checks the signature
on-chain. Note the attestation carries the tier, not the credential ID or score.

| Step | Screenshot |
|---|---|
| **The loan is open:** 100 CCD borrowed, 105 CCD to repay (5% flat) in 360 payments of 0.291666 CCD, one every 6 hours. Status: On schedule. | ![](images/testing/2-borrower1-15.png) |
| The pool: 0 available, 100 lent out, 1 open loan. | ![](images/testing/2-borrower1-17.png) |

<img src="images/testing/2-borrower1-16.png" width="260" alt="Borrower1 wallet balance after borrowing">

Borrower1's wallet after receiving the loan.

**Result: pass.** Paid credit check over x402; tier credential; ZK proof of tier and age; loan released
by the contract. The platform, pool and lenders never saw Borrower1's name, score or birth date.

---

## 3. Lender tries to withdraw money that is lent out

**Goal:** the contract, not just the website, stops a lender from taking out money that is lent to a
borrower.

| Step | Screenshot |
|---|---|
| With all 100 CCD lent to Borrower1, Lender1 tries to withdraw 100 CCD. | ![](images/testing/3-withdraw-01.png) |
| **Refused:** *"The pool does not hold enough CCD for that right now."* The contract rejected the transaction on-chain (`InsufficientLiquidity`), and the refused transaction is public on CCDScan. Lender1's deposit is still worth 100 CCD. | ![](images/testing/3-withdraw-02.png) |

<img src="images/testing/3-withdraw-03.png" width="260" alt="Lender1 wallet after the refused withdraw">

Lender1's balance dropped by about 6.5 CCD, which is the network fee for the refused transaction.
Concordium charges for a rejected transaction too. The 100 CCD stayed in the pool.

**Result: pass.** Lenders can only withdraw what is not lent out. Found while testing: the website sends
the withdraw without checking first, so the lender pays a fee to learn the answer. Planned fix: check
the available amount before sending.

---

## 4. Borrower3: declined for poor credit

**Goal:** a borrower with poor credit gets a clear "no", no credential, and no way to borrow.

| Step | Screenshot |
|---|---|
| Borrower3 opens the site. The pool and both agents are shown. | ![](images/testing/4-borrower3-01.png) |
| Borrow tab, step 1. | ![](images/testing/4-borrower3-02.png) |
| Clicking **Check my credit**. | ![](images/testing/4-borrower3-03.png) |

<img src="images/testing/4-borrower3-04.png" width="300" alt="Wallet: sign the credit check request">

Borrower3 signs the request.

| Step | Screenshot |
|---|---|
| **Declined. Credit score below the lending threshold.** Steps 2 and 3 stay locked: no credential, so no proof and no loan. The platform still paid the agency 5 CCD over x402, the same as a bank paying for a credit report whatever the result. | ![](images/testing/4-borrower3-05.png) |

**Result: pass.** The pool never saw Borrower3. The decline happens before any credential exists.

---

## 5. Borrower1: payments fall behind, then catch up

**Goal:** missed payments show as arrears, paying them puts the loan back on schedule, and the
interest goes to the lenders.

| Step | Screenshot |
|---|---|
| The next day: the pool still has 100 CCD lent out. | ![](images/testing/5-repay-01.png) |
| **Behind:** three payments have come due (one every 6 hours) and none was paid. 0.875 CCD is overdue. The loan defaults only if the oldest payment becomes a full day overdue. | ![](images/testing/5-repay-02.png) |
| Clicking **Pay overdue 0.875000 CCD**. | ![](images/testing/5-repay-03.png) |

<img src="images/testing/5-repay-04.png" width="290" alt="Wallet: p2p-lending.repay 0.875 CCD">

The wallet: `p2p-lending.repay` on contract 13259, 0.875 CCD.

| Step | Screenshot |
|---|---|
| **Back on schedule.** Paid 0.87 CCD, 104.12 CCD remaining, next payment 4 of 360. | ![](images/testing/5-repay-05.png) |
| **The pool:** 0.87 CCD available again, 99.16 CCD lent out, and pool value **100.04 CCD**. Of the 0.875 CCD paid, about 0.833 was principal and 0.042 interest. The interest raised the value of the lender's shares: Lender1's 100 CCD deposit is now worth 100.04 CCD. | ![](images/testing/5-repay-06.png) |

**Result: pass.** Arrears are cleared in one payment, the loan returns to "On schedule", nothing is
reported to the credit agency, and the interest goes to the lender.

---

## On-chain evidence: x402 credit-check payments

Each is a 5 CCD payment from the platform (Operator1) to the credit agency (Agency1), sponsored by
the facilitator (Facilitator1), which paid the network fee.

| When (UTC) | Check | Transaction |
|---|---|---|
| 5 Dec 16:21 | First paid check (server-side smoke test) | [`6fe45e46…d553`](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=6fe45e46ae1468d302b88355838a9c636f6c39fa716c1b5a3ee4c5971858d553) |
| 5 Dec 22:59 | Borrower1, first check (approval later lost to issue #1) | [`3ef5a758…ac32`](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=3ef5a7586fd5b6344fe737d58298caaab9a7a767c886cc958fcc543d5eb6ac32) |
| 5 Dec 23:01 | Borrower1, second check (also hit issue #1) | [`582d0f57…d36e`](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=582d0f5783d1caa31a370b1a25d927bd5359239be2701cfa647e78f04d85d36e) |
| 5 Dec 23:07 | Borrower1, check used for the credential | [`06b8662f…401f`](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=06b8662f71eba90dc62965f6729379069836f5424768917c57b078119a65401f) |
| 6 Dec 19:31 | Borrower3, declined | [`1c44082e…0179`](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=1c44082e287f070241bb42435b53adc2aadfe91daa5b2ca5428d13402d8c0179) |

## What the automated tests cover

- **Contract (22).**
  - A full loan cycle with interest; installments every 6 hours; paying early; interest shared by
    the lenders who were in the pool when it was paid.
  - Default one day after the oldest missed installment; arrears paid in time avoid default; a
    defaulted loan can still be repaid.
  - Borrowing is refused for a wrong verifier key, a tampered tier, someone else's attestation, an
    expired attestation, or a replayed nonce.
  - Tier limits; one open loan per account; no borrowing more than the pool holds.
  - Lenders can't withdraw lent-out funds or other lenders' deposits; no overpaying; only the admin
    can change settings.
- **Verifier (22).**
  - Borrower and lender challenges ask for exactly the right statements: tier ≥ N from our registry,
    and 18+ from accepted identity providers.
  - Proofs are rejected if they are invalid, a lower tier, missing the age proof, carrying an extra
    credential, from an untrusted issuer, inactive, or answering another (or a swapped)
    challenge. A challenge can be answered once only.
  - The loan watcher reports a defaulted loan once, with its credential, and never reports repaid
    loans. The keeper marks a loan defaulted one day after a missed installment.
  - The verifier's signature matches what the contract checks.
- **Agency (6).**
  - Score bands: good is tier 2, fair is tier 1, poor or unknown gets no credential.
  - The account owner must sign the request, once, before it expires.
  - The issue token is single-use and the holder is checked.
  - A default report revokes the credential, marks the credit file and refers collections, but only
    when it is signed by our verifier and the loan is defaulted on-chain.

**Not tested live:** the default path, where a loan goes a full day overdue, the verifier reports
it and the agency revokes the credential. Each step is covered by the contract, verifier and agency
tests above. Running it live needs a loan left unpaid for over a day.

## Issues found

See [`09-issues.md`](09-issues.md). One real bug was found and fixed during live testing: the credential
issuer's nonce went out of date. It also showed two improvements for later:
- don't use up a one-time approval when the issuer fails
- check the available amount before sending a withdraw
