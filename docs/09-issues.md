# Issues found along the way

Real problems we ran into while building and testing P2P Finance: what we saw, the cause, and the fix.
Newest at the bottom.

---

## 1. Adding the credit credential failed: "Could not submit transaction" (5 Dec 2026)

**When:** first full round-trip test on the hosted website, with a real Browser Wallet.
Lender1 had verified 18+ and deposited 100 CCD. Borrower1 had passed the credit check, and the
platform had paid the agency 5 CCD over x402.

**What we saw:** clicking **Add credential to wallet** showed:

> credential issuer answered 500: "Could not submit transaction."

The issuer's log (`logs/issuer.log`) said:

```
Using nonce 2 to send the transaction.
Failed to submit transaction: ... status: InvalidArgument, message: "Duplicate nonce"
```

**Cause:**
- Every account on Concordium numbers its transactions 1, 2, 3, and so on. That number is the *nonce*.
  The chain refuses a number that has already been used.
- The credential issuer (Concordium's `web3id-issuer` service) signs as Agency1. It reads Agency1's next
  nonce **once, when it starts**, then counts up by itself.
- After the issuer started, Agency1 also signed transactions from a separate script, `agent.ts`, to
  register the agency as a CIS-8004 agent and pin its Agent Card. Those used nonces 2 to 4.
- The issuer still believed the next nonce was 2. The chain rejected each attempt as a duplicate, and
  the issuer never re-checked.

**Fix:** restarted the issuer. It read the chain again and started at nonce 5. No code changed.

**Knock-on problem: "approval expired or already used; apply again."** The retry then failed with this
message:
- A passed credit check gives the borrower a single-use approval that lasts 10 minutes.
- The agency marks the approval used as soon as the credential is requested, *before* the issuer
  succeeds. So the failed attempt had used it up.
- Fix for the test: click **Check again** for a new approval. The platform paid the agency another
  5 CCD. Then **Add credential** worked: "In your wallet (tier 2)".

**Lessons and follow-ups:**
- One account, one signer. If two programs send transactions from the same account, they must share
  the nonce or re-read it from the chain. In production, the issuer should re-read the nonce when it
  sees "Duplicate nonce", or be the only program that signs for Agency1.
- Don't use up a one-time approval until the work behind it has succeeded. Planned fix, not built
  before the deadline: put the approval back if the issuer fails (`services/agency/src/agency.ts`).
  Then a server error never forces the borrower, and the platform's wallet, through a new paid check.
- Every x402 payment was settled when its check ran. Borrower1 needed three checks before a
  credential went through, so the platform paid 15 CCD instead of 5 (transactions in
  [`10-testing.md`](10-testing.md)). A real bureau would refund or reuse a check when the failure
  was on its side.
