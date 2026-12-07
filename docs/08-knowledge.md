# Knowledge guide: how P2P Finance works

A plain-language guide to the concepts behind this project, collected from our
working sessions. Each part starts with the question as it was asked, followed by
the answer. Start with part 1 for the overview, then read any part on its own. New
questions and answers get added at the end.

---

## 1. What we built, step by step

**Question:**
> but first lets start at high level give me 10-15 1 liners for what we did from the
> beginning and i will ask questions.

**Answer:**

1. **Designed the idea:** peer-to-peer lending where the borrower's verified identity
   and credit tier take the place of collateral, and lenders stay anonymous.
2. **Set up the identity layer:** every borrower and lender account sits on a
   Concordium ID, a real person checked by an identity provider.
3. **Created the credit credential system:** an on-chain credential registry
   (`13227,0`) where the credit agency issues a "credit tier" credential into the
   borrower's wallet, carrying only the tier band, never the score.
4. **Wrote the lending pool smart contract:** it holds lenders' CCD, issues them pool
   shares, and releases loans only against a signed approval from the verifier.
5. **Added the loan rules:** good credit up to 100 CCD, fair up to 50, 5% flat
   interest, 90 days, 360 payments every 6 hours, no late fees, and default after a
   day overdue. Deployed as pool `13259,0`.
6. **Built the verifier service:** it checks the borrower's zero-knowledge proof
   ("tier ≥ N and 18+") off-chain and signs the approval the contract requires.
7. **Built the credit agency service:** the borrower proves the account is theirs by
   signing, the agency checks their credit file, and on approval issues the tier
   credential.
8. **Automated defaults:** the verifier marks overdue loans "Defaulted" on-chain and
   reports only those to the agency. The agency then revokes the credential, lowers
   the credit score and records a collections referral.
9. **Built the website:** wallet connection, a Lend tab (deposit and withdraw) and a
   Borrow tab (credit check → add credential → prove and borrow → pay installments).
10. **Put it online:** the website on Vercel
    (https://p2p-finance-green.vercel.app), and the Pi's two services made public
    through Tailscale Funnel.
11. **Added the lender identity check:** lenders prove "verified person, 18+" with a
    zero-knowledge proof before depositing.
12. **Registered two agents on Concordium's Agent Registry:** the Credit Agency
    (#1755) and the Pool Verifier (#1756), each with a public Agent Card and a valid
    badge, owned by business-verified accounts.
13. **Added the "Who you're dealing with" panel:** your browser checks both agents'
    badges itself, and the site refuses to contact an agent that fails.
14. **Built agent-to-agent payment (x402):** the platform pays the credit agency 5 CCD
    per credit check, with a separate facilitator account paying the network fee and
    settling it on-chain.
15. **Documented the business model and roadmap:** the platform is the bank, the
    agency is the bureau. Built and planned parts are clearly marked.

---

## 2. Identity on Concordium vs. KYC in a centralized system

**Question:**
> So tell me something, in a normal centralized systems, like for example, I do some
> KYC, some brokerage, I attach my license or whatever, and then they approve me to
> create an account. So this part of it is similar with Concordium too. It's just
> that we verify. So then Concordium gives an ID to say you have an identity. Is that
> right way to think? And just like in centralized systems, somebody is verifying my
> KYC and saying I am a person. Here, Concordium also have they chose some provider
> who does it, right? Similar to that.

**Answer:**

Yes, that's the right way to think about it, with one correction and a few important
differences.

**The correction: Concordium doesn't verify you itself.** Just like a broker hires a
KYC company, Concordium approves third-party **identity providers**: licensed
identity-verification companies. You show them your passport or license and a
selfie, they check it, and they issue you a digital **identity**. On testnet, "Test
IDP (Personal)" and "Test IDP (Business)" are fake providers that approve everyone
instantly. That's why creating Lender1 and Borrower1 was so quick. On mainnet it's
real verification.

**What's the same:** someone trustworthy checks your documents once and vouches that
you're a real person.

**What's different:**

| | Centralized (e.g. a brokerage) | Concordium |
|---|---|---|
| **Who keeps your details** | The broker stores your passport copy, and so does every other company you sign up with | The identity sits in **your wallet**. The provider keeps its own regulated record, but apps never receive your documents |
| **Reuse** | Every new service makes you do KYC again | Verify once. Every account you create carries proof that a verified person is behind it |
| **What an app learns** | Everything you uploaded | Only what you choose to prove, e.g. "over 18" or "lives in the EU", via zero-knowledge proofs, with no name or birth date |
| **On the blockchain** | n/a | Your account shows only an address. Your name is not on-chain |
| **If something goes wrong** | The company already knows who you are | Private by default, but with a **legal order** the provider plus independent "anonymity revokers" can reveal who owns an account. Nobody can do it alone |

The last row is the key idea: **private by default, accountable when legally
required.** A normal blockchain gives you privacy but no accountability. A bank
gives you accountability but no privacy. Concordium gives both.

**How our project uses it:**
- **Lenders:** prove "verified person, 18+". The pool never learns who they are.
- **Borrowers:** prove the same, plus their credit tier. The pool learns only
  "tier 2, adult".
- **Agents:** the Credit Agency's and Pool Verifier's owners are verified by the
  **business** identity provider, which is like a company's KYC.
- **Collections after a default:** the legal disclosure route in the last row is
  the backstop for finding a borrower who disappears.

**Our credit agency is a second layer on top.** The identity provider says "this is
a real person". Our agency then adds "and this person's credit is good", which is
something a centralized system would get from Equifax.

---

## 3. Does depositing verify the lender's identity?

**Question:**
> YES!! was able to connect. i am lender now and see both tabs.
> So how do i know my app will verify identity??
> if i click deposit wil it verify my identify as lender? ths is just concordium id
> verification

**Answer:**

No, Deposit doesn't run a separate identity check, and as the rules stand it doesn't
need to. On Concordium, **every account is created from a verified identity**. When
Lender1 was made in the wallet, an identity provider checked the ID first, and the
account is tied to that identity on-chain. An account can't exist without one. The
pool also only takes deposits from accounts (it rejects deposits from other smart
contracts), so whoever deposits always has a Concordium ID behind them.

So the lender rule, "only needs an identity", is enforced by Concordium itself: the
pool doesn't need to see any personal details. That's also why lenders stay
anonymous. The pool sees only an account address, never a name.

**Borrowers are different.** On the Borrow tab, the wallet has to prove more: "my
credit tier is good or fair" and "I'm over 18". It does this with a zero-knowledge
proof, which shows those facts without revealing anything else.

**Follow-up:**
> Yes can you add that identity step too !! i like the quick "prove you're 18+" check

**Answer:** Added. The Lend tab now shows a **"Verify identity (18+)"** box, and
Deposit stays greyed out until it's done. The wallet produces a zero-knowledge proof
that a verified person aged 18 or over is behind the account, the verifier checks
it, and the card shows a green "Identity verified · 18+" badge. Only "yes, 18+" is
shared, never a name or birth date. Withdraw always works without it. Note for the
demo: the check runs on the website and verifier, not inside the pool contract, so
someone could still deposit by calling the pool directly. That's acceptable because
every Concordium account already has a verified identity behind it.

---

## 4. Are we using Concordium's verified-agent features?

**Question** (looking at Concordium's page "Why AI Agents Need Verified Identity":
"Agents Can Act, but Counterparties Need Assurance", "Trust Checks without Exposing
Personal Data", "Agent Identity Needs an Accountable Human Behind It"):
> Oh man - i forgot this totally. Are we using any of this functionality ??

**Answer** (at the time, before steps 12–14 were built):

Partly, and it was the most important gap left. Against the three cards:

1. **"Trust checks without exposing personal data": yes, this is the core of our
   app.** Borrowers prove "credit tier ≥ N" and "18+" with zero-knowledge proofs,
   lenders prove 18+ the same way, and no names, scores or birth dates go on-chain.
2. **"Every agent traces back to an accountable human or entity": half done.** The
   credit agency (Agency1) and the verifier (Operator1) already acted from accounts
   with a verified Concordium ID, but neither was registered in Concordium's Agent
   Registry (CIS-8004), so neither had the "Verified by Concordium" badge.
3. **"Agents act, counterparties need assurance" (x402 payments): not started.**

The plan was: (1) register both services as agents with public Agent Cards, (2) show
a "Who you're dealing with" panel on the website that checks the badges live and
refuses to contact an agent that fails, (3) x402 payments as a stretch goal.

**Follow-up:**
> so if we do 1 and 2 are we addressing this functionality -
> Why AI Agents Need Verified Identity
> AI agents already move money; they just can't prove who's accountable behind them.

and

> Which steps are taken care by the 1 and 2 you are building??

(looking at Concordium's "Verified Agents" menu: Agent Registry, Agent Identity &
Trust, Agent-to-Agent Settlement)

**Answer:** Yes. Our agents act on money (approving loans, marking defaults), and
after 1 and 2 they prove who is accountable behind them.

| Concordium item | Covered by 1 and 2? |
|---|---|
| **Agent Registry**: register and verify agents on-chain | ✅ Both registered (#1755, #1756); the website verifies them live |
| **Agent Identity & Trust**: a verified human or enterprise behind every agent | ✅ Each owner has a business-verified Concordium ID, shown in the panel |
| "Counterparties need assurance" | ✅ Borrowers and lenders see the check before they sign anything, and the site enforces it |
| "Trust checks without exposing personal data" | ✅ Already done: zero-knowledge tier and 18+ proofs |
| **Agent-to-Agent Settlement**: payments between agents | ❌ Not by 1 and 2. That's x402, done later (part 7) |

One honest point for the write-up: our agents are automated services, not chat-style
AI. That fits the registry's definition of an agent.

---

## 5. The pool is code; why is the verifier an agent?

**Question:**
> Also i have fundamental question. It makes sense that Agency1 is needed as they
> are the ones doing KYC and credit checks offline and give the Burrower a score.
> But when it comes to pool operator thats just truly smart contract or code that
> controls the pool right? i know we registered it as agent because agent can be
> just code? can you clarify our decision for this.

**Answer:**

You're right that the pool itself is just a smart contract, and **we didn't register
the contract as an agent.** Agent #1756 is a separate program that runs on the Pi
next to it.

| Piece | What it is | Who has to be trusted |
|---|---|---|
| **Lending pool** (contract `13259,0`) | Code on the chain. Holds the CCD and enforces the rules: limits, interest, schedule, default timing | Nobody. Anyone can read the code, and it can't be secretly changed |
| **Pool Verifier** (agent #1756) | A program on the Pi that holds a signing key and makes decisions | Whoever runs it, so it needs an accountable owner |
| **Credit Agency** (agent #1755) | A program on the Pi doing credit checks and issuing credentials | Same |

**Why the verifier is an agent:**
1. **The contract can't check a zero-knowledge proof itself.** Checking a borrower's
   identity and credit-tier proof is too heavy to do inside a Concordium contract. So
   the verifier checks the proof off-chain and signs a short approval, and the
   contract only checks that signature. Without the verifier's signature, the pool
   won't lend.
2. **That makes the verifier the gatekeeper for the pool's money.** If it were
   dishonest or hacked, it could approve someone who shouldn't get a loan. Lenders
   deserve to know who is answerable for it, and the badge shows that: a
   business-verified Concordium identity behind it.
3. **It takes actions that affect real people, on its own:** it marks loans as
   defaulted, reports defaults to the credit agency, and those reports cause a
   credential to be revoked and a mark on someone's credit file. Software acting on
   its own with consequences like that is what the registry means by an agent. It
   doesn't have to be an AI.

**One more reason:** Operator1 is also the pool's **admin**. The admin can change the
verifier key and the lending limits, so the same accountable company sits behind
those powers too.

**In short:** the contract is trusted because its code is public. The two agents are
trusted because a verified company is answerable for them. That split, "code you can
check" plus "agents with a verified owner", is a clean story for the judges.

---

## 6. The business model: the platform is the bank, the agency is the bureau

**Question:**
> Credit agency only delivers the credit score!! So tomorrow when we actually take it
> to production. It will serve same thing. They just give the credit score and they
> dont get into other lending decisions.
> the pool verifier in our case is the company that actually sets up the platform for
> lenders and borrowers to come and do their lending and borrowing. But tomorrow if
> borrower runs away then the pool verifier can go aftert the borrower and do
> colleciton agency stuff. Not only that they set the parameters of Loan terms of
> interests, whether loan is for what period, penaltis etc... SO that way borrower
> and lenders are just customers for lending pool to get their loan and get their
> interest payment .. in that sense pool verifier we can say is like the Bank but
> with lenders and borrowers bohth are customers. normally bank lends money themselves
> iun this case it just lends platofrm and gurantees for everything to work for
> lenders to securely lend knowing borrowers cant just run away.

**Answer:**

That's a clear business model. **P2P Finance, the company running the pool, is the
bank.** It sets the loan terms, runs the platform, approves loans through its
verifier, and does collections. Lenders and borrowers are both its customers. The
credit agency is like Equifax: it gives a score and stays out of lending decisions.
Unlike a bank, the platform doesn't lend its own money; it connects lenders' money to
verified borrowers.

| Party | Role | Comparable to |
|---|---|---|
| **P2P Finance** (platform operator, runs the pool verifier #1756) | Sets the loan terms, runs the platform, approves loans through its verifier, chases defaults | A bank, except it lends its customers' money, not its own |
| **P2P Credit Agency** (#1755) | Scores borrowers and issues the tier credential. Nothing else | A credit bureau |
| **Lenders** | Customers who earn the interest | Depositors |
| **Borrowers** | Customers who get loans against their identity and credit tier | Borrowers |
| **Lending pool** (contract `13259,0`) | Holds the money and enforces the terms | The vault and the rulebook |

Three things needed settling:

1. **Collections should move from the agency to the platform, but the platform has
   to learn who the borrower is.** The platform never learns who borrowers are;
   that's the privacy promise. To chase someone it needs their identity, and only in
   that one case. Two honest ways: **(a)** the agency, which already knows the
   borrower from the credit check, hands the identity over on default, and the
   borrower agrees to this up front in the loan terms; or **(b)** Concordium's legal
   disclosure process (identity provider plus anonymity revokers, part 2). Recommended:
   (a) as the working mechanism, (b) as the legal backstop.
2. **Be careful with the word "guarantee".** Today, if a borrower defaults, the
   lenders carry the loss. What the platform really gives lenders is: every borrower
   is a verified real person, defaulting damages their credit, and the platform
   chases the debt. That's a strong deterrent plus recovery, not a guarantee. For a
   real guarantee, the platform keeps a **reserve fund**, for example a slice of each
   loan's interest set aside to cover defaults.
3. **Who sets the terms is already the platform.** It decides interest, length,
   payment schedule and limits. In our contract, only the borrowing limits (and the
   verifier key) can be changed after launch. Interest, length and schedule are fixed
   for the life of a pool, and new terms mean a new pool. That's a selling point:
   borrowers know the terms can't change under them.

**Follow-up:**
> lets say we keep some reserve fund or insurance.
> lets not make too many coding changes for now.
> So i want to meet the hackathon deadline and later develop this app further.

**Answer:** Done with documentation only, no code. The README now has a "Who does
what: the platform is the bank, the agency is the bureau" section, describing
production collections by the platform (agency hands over identity on default only)
and a reserve fund or insurance financed from interest. It's honest about today: on
testnet, defaults are carried by lenders and the agency records the collections
referral. The roadmap lists, in order: reserve fund, collections by the platform,
x402 (since built), stablecoin loans, repayment credentials, mainnet.

---

## 7. Agent-to-agent settlement and x402

**Question:**
> one last thing i still have - Agent-to-Agent Settlement
> What does this mean? and i think we have not encorportated this yet???

**Answer:**

Right, it wasn't built yet. "Agent-to-Agent Settlement" means software agents
**paying each other automatically** for services, with no human approving each
payment. The typical flow is called **x402**, after the HTTP status code
`402 Payment Required`:
1. Agent A asks Agent B for a service, such as a credit check.
2. B replies "payment required: 5 CCD to this address".
3. A pays on-chain by itself.
4. B checks the payment and delivers the result.

In our app, the natural pairing is: **the Pool Verifier (#1756), i.e. the platform,
pays the Credit Agency (#1755) a small fee for each credit check.** Banks pay bureaus
per credit report, and the borrower pays nothing.

**Follow-up:**
> so you are saying the x402 protocol is not ready to use yet - from their docs you
> dont see this implemented??

**Answer:** That earlier impression was wrong. After checking Concordium's
announcement and npm: **x402 is ready on Concordium.** The official package
`@x402/concordium` was merged into the x402 Foundation's repository in June 2026,
includes client, server and facilitator code, supports paying in CCD on testnet, and
works with our SDK version. What is **not** ready is **Protocol-Level Locks**, which
would hold money until the other side delivers; Concordium lists them as "coming
soon".

**Follow-up:**
> please build x402 credit check payment - we can do just 5 ccd as payment for now.
> please confirm you think this is possible.

**Answer:** Confirmed and built. How it works when a borrower clicks "Check my
credit":
1. The borrower signs the message in their wallet.
2. The website hands the signed request to the Pool Verifier (#1756).
3. The verifier asks the Credit Agency (#1755), which answers "402: pay 5 CCD".
4. The verifier checks the payment goes to Agency1 and is no more than 5 CCD, then
   signs the payment from Operator1.
5. **Facilitator1**, a separate account, checks the payment, pays the network fee,
   and submits it. x402 on Concordium requires the fee payer to be neither the payer
   nor the receiver, which is why a third account was needed (created under the
   business identity).
6. Once the payment is final (about 7 seconds), the agency returns the decision.
7. The website shows "The platform paid the Credit Agency 5 CCD for this check" with
   a link to the transaction.

If the check itself fails, for example a bad signature, the payment is never
submitted, so the platform doesn't pay for errors. The network fee is about 6.8 CCD
per payment on testnet, paid by Facilitator1 (accepted: "yes 6.8+ 5 also is ok").
First payment on testnet:
`6fe45e46ae1468d302b88355838a9c636f6c39fa716c1b5a3ee4c5971858d553`.

**Where we stand on Concordium's "Verified Agents" menu:**

| Concordium item | Status |
|---|---|
| **Agent Registry**: register and verify agents on-chain | ✅ Both agents registered; the website checks their badges live |
| **Agent Identity & Trust**: a verified human or enterprise behind every agent | ✅ Business-verified owners behind both agents |
| **Agent-to-Agent Settlement**: payments between agents | ✅ x402 credit-check payments. Protocol-Level Locks on the roadmap |

---

## 8. How a Concordium ID is tied to you (seed phrase, passport, keys)

**Question:**
> Also, tell me something. When the Concordium gives a Concordium ID to say that, you
> know, this identity provider already checked I'm an identity, at this point, how
> are they recognizing me? Let's say I'm a borrower, right? So I still haven't, does
> it do after I create the seed phrase, or like how does it know the ID is there?
> Because of course, in real world, I've given my driver license or whatever,
> passport, let's say. So then I as a borrower, I gave the passport and the provider
> has said, yes, he's a real person. And then I get a Concordium ID. But how is the
> Concordium ID relating to me? Is it just based on the passport details? Is it like
> a hashed one? Or have I already created the seed phrase? So then it can say that,
> hey, this seed phrase has already, you know, has the Concordium ID. Can you tell me
> that a little bit of detail I want to understand?

**Answer:**

The short answer: **the seed phrase comes first.** The link between you and your
Concordium ID is **secret keys made from your seed phrase**, signed off by the
identity provider after it checks your passport. It's **not a hash of your
passport.**

**Step by step, for you as a borrower:**

1. **You create the wallet and get your seed phrase.** No identity exists yet. The
   seed phrase is the master secret everything else is calculated from.
2. **The wallet makes identity secrets from your seed.** Before talking to any
   provider, it derives a few secret numbers. The main one is an **ID credential
   secret**, which never leaves your device. From it, the wallet calculates a
   matching **public identifier**, which can be shown safely. It's like a padlock
   (public) and its key (secret).
3. **The wallet sends an identity request to the provider you pick.** The request
   contains:
   - your **public identifier**
   - a **locked copy of that identifier** that only the independent **Privacy
     Guardians** (formerly called "anonymity revokers") can open, and only several of
     them together
   - mathematical proofs that the request was built correctly

   It does **not** contain your secret or your seed.
4. **The provider does the KYC.** You show your passport or driver's license and do a
   selfie or liveness check. The provider then writes in its own records: **"public
   identifier X belongs to this person, passport number …"**. That record is the
   real-world link to you, and it stays with the provider.
5. **The provider signs your identity and sends it back to your wallet.** This signed
   package, the **identity object**, contains your details (name, date of birth,
   nationality, document number and so on) and the provider's signature. The
   signature binds those details to **your secret**. Only someone holding your secret
   can ever use this identity. It's stored **in your wallet only**, not on the
   blockchain.
6. **You create accounts from the identity.** When the wallet creates Borrower1, it
   puts an **account credential** on-chain. It contains:
   - **commitments** to your details: sealed versions that hide the values but lock
     them in, so you can later prove facts about them
   - a fresh, scrambled copy of the provider's signature, proving a real provider
     signed this; it's scrambled so that two of your accounts can't be linked to
     each other
   - the locked identifier for the Privacy Guardians

   The account's signing keys also come from your seed. No name, no passport number,
   nothing readable goes on-chain.

**So how does the Concordium ID "relate to you"? It's tied to you in two ways:**

| Tie | What makes it | Who can use it |
|---|---|---|
| **Cryptographic** | Secrets derived from **your seed phrase**, bound to your details by the provider's signature | Only you, through your wallet |
| **Legal** | The provider's record: "public identifier X = this passport holder" | The provider, plus the Privacy Guardians under a court order |

On a "hash of the passport": close in spirit. The on-chain **commitments** work like
hashes: they hide the value and lock it in. But they're special, because they let you
prove facts later ("born before 2008") without revealing anything else. A plain hash
couldn't do that.

**Seed phrase consequences:**
- **Lose the seed:** you lose control of the identity and all its accounts. You'd
  have to do KYC again for a new identity.
- **Restore the seed on a new device:** the wallet recalculates the same secrets and
  recovers your identity and accounts.

**How this shows up in our app:** when Borrower1 proves "18+" or Lender1 does the 18+
check, the wallet proves it against the **sealed date of birth already on-chain** in
the account credential. Nobody contacts the identity provider at that moment, and the
verifier only sees "yes, 18+". That's why proofs are fast and private.

**Testnet note:** "Test IDP" skips the passport step and signs a made-up identity,
but every cryptographic step above is real.

**Follow-up:**
> So if I am a borrower or a person, I created a wallet, I have the secret keys, and
> then Concordium creates the ID or whatever. Then I have a link to go to the
> provider, and then that provider knows my Concordium ID, and then I only give the
> passbook to the provider, and then they verify, and then this connected back to the
> Concordium saying I am an identity that is true, right?

**Answer:** Almost exactly right. Three small corrections, all about *who* does each
step:

| What you said | What actually happens |
|---|---|
| "Concordium creates the ID" | **Your wallet** creates the identity request on your device, from your secret keys. Concordium the company isn't involved here, and nothing goes on the blockchain yet |
| "The provider knows my Concordium ID" | Yes, sort of. When you pick a provider, the wallet opens the provider's page and passes along your request with your **public identifier**. That's what the provider sees, never your secret keys |
| "Connected back to Concordium saying I am an identity" | The provider sends the signed identity **back to your wallet**, not to Concordium or the blockchain. The blockchain only hears about it when you create an account (step 6 above) |

**The sentence, corrected:**

> I create a wallet and get my seed phrase. **My wallet** makes my secret keys and an
> identity request with my public identifier. The wallet takes me to the provider and
> hands it that request. I show my passport **only to the provider**. The provider
> verifies me, records "this public identifier = this person", signs my identity and
> sends it **back to my wallet**. When I create an account, my wallet puts a proof on
> the blockchain that a real provider signed my identity, and the blockchain accepts
> it.

**How the blockchain knows the provider's signature is real:** it already has each
approved provider's **public key** on record. When your account's proof arrives, the
chain checks the signature against that key. It doesn't need to call the provider or
see your passport.

**So the passport goes to the provider only, and the provider talks to your wallet
only.** The blockchain never deals with your documents, just math it can check.

**Follow-up:**
> So basically the provider is also on the blockchain. From the blockchain is able to
> sign the transaction so that I get the ID back in my wallet, right? So because they
> are connected, that's why they're able to sign it into my wallet directly.

**Answer:** Not quite. The provider is **known to** the blockchain, but it doesn't
**sign a transaction** to put the ID in your wallet. Issuing your identity happens
**off the blockchain**.

**What's actually on the blockchain:** a registry of approved identity providers. Each
one's **name and public key** is recorded on-chain through Concordium's governance
process. Our own website reads this list: the "Test IDP (Business)" name in the "Who
you're dealing with" panel came straight from the chain.

**How your ID reaches your wallet:**
1. Your wallet sends the request to the **provider's website or server** over the
   internet, like any app talking to a server.
2. The provider checks your passport and **signs your identity with its private
   key**. This is a cryptographic signature, like a digital stamp. It's not a
   blockchain transaction.
3. The provider's server sends the signed identity **straight back to your wallet
   over the internet**. No blockchain involved, no fee, nothing recorded on-chain.

**The blockchain only gets involved later**, when **your wallet** creates an account.
Then your wallet sends a transaction with the account credential (step 6 above). The
chain looks up the provider's public key in its registry and checks the signature is
genuine.

**An analogy:** the passport office stamps your passport at its own desk, not at the
border. The border keeps a list of genuine stamps. When you travel, the border checks
your stamp against the list, and doesn't need to phone the passport office.

| | Passport analogy | Concordium |
|---|---|---|
| Who stamps or signs | The passport office, at its desk | The identity provider, on its own server |
| How you get it | Handed to you | Sent to your wallet over the internet |
| The list of genuine stamps | Kept at the border | Providers' public keys on the blockchain |
| The check | Border checks your stamp | The chain checks the signature when your wallet creates an account |

**Why it's designed this way:** your personal details never travel through the
blockchain, where they'd be public forever. Only the provider sees them, and only
your wallet keeps them.

**Follow-up:**
> At this point I'm still local & not on blockchain yet .. I have concordium wallet,
> & provider has signed my KYC .. now I can go to blockchain & any smart contract
> knows I'm verified identity wise

**Answer:** Almost. There's one step in between, and a limit on what a smart contract
can know.

**The missing step: create an account.** Right now you have the **identity** in your
wallet, on your device only. The blockchain doesn't know you exist yet. To appear on
the blockchain, you **create an account** in the wallet. The wallet then sends one
transaction carrying your **account credential**: sealed versions of your details
plus the proof that a real provider signed them. The chain checks it, and only then
does your account exist on-chain.

| Stage | Where you are | Blockchain knows you? |
|---|---|---|
| Wallet + seed phrase | Your device | No |
| Provider signed your identity | Your device (identity in wallet) | No |
| **Account created** | **On-chain** (account + credential) | **Yes: an address backed by a verified identity** |

**What any smart contract then knows automatically:** that **a verified person is
behind your account.** Every Concordium account is created this way, with no
exceptions, so if your account calls a contract, the contract can rely on it. Our pool
uses exactly this for lenders: it only accepts deposits from accounts, and every
account has an identity.

**What a smart contract does *not* know:**
- **Who you are.** No name, no passport number. It only sees an address.
- **Facts about you, like "over 18" or your credit tier.** It can't read your sealed
  details, and checking a zero-knowledge proof is too heavy to do inside a Concordium
  contract.

That second point is why our project has the **verifier**. To prove "18+ and credit
tier 2":
1. Your wallet makes a zero-knowledge proof from your sealed details.
2. The **verifier**, off-chain, checks the proof against your account's credential on
   the chain.
3. The verifier signs a short approval.
4. The **smart contract checks that signature**, which is easy for a contract, and
   lends.

**The accurate version of the sentence:**

> I have a wallet, and the provider has signed my identity, still only on my device.
> When I **create an account**, I'm on the blockchain, and **any smart contract knows
> a verified person is behind my account**. If a contract needs a **fact** about me,
> like "18+" or a credit tier, I prove it with a zero-knowledge proof, checked by a
> verifier the contract trusts.

**Follow-up:**
> Oh ok - so nothing on Concordium blockchain exists that is not verified identity ?

**Answer:** Nearly. **Every account** on Concordium is backed by a verified identity,
but not **everything** on the chain is an account:

| Thing on the chain | Has a verified identity? | Notes |
|---|---|---|
| **Accounts** (Lender1, Borrower1, Operator1…) | ✅ Yes, always | No account can be created without an identity credential. Business accounts (like Agency1) are verified as companies |
| **Smart contracts** (our pool `13259,0`, the credential registry, the Agent Registry) | Indirectly | A contract is code with no identity credential of its own, but it was **created by an account** that has one, and that creator is recorded on-chain (see the follow-up below) |
| **Web3 ID credentials** (our credit tier credential) | ❌ Not an identity | Anyone can set up an issuer. A credential is only as trustworthy as whoever issued it, which is why our agency carries a badge |
| **Agent NFTs** (agents #1755, #1756) | Indirectly | The agent is a token, and its **owner** is an identity-verified account |

**This is why our pool only accepts deposits from accounts.** A deposit coming from
another smart contract would have no identity behind it directly, so the pool rejects
it with an `OnlyAccount` error.

**Two caveats:**
1. **The identity proves who *created* the account, not who's using it now.** If
   someone hands their account keys to another person, the chain can't tell. The
   original owner stays accountable, which is a strong reason not to share keys. For
   lending, it also means a defaulter can't escape by blaming someone else: the debt
   traces to the identity behind the account.
2. **On testnet, "verified" means nothing real.** The Test IDPs approve anyone with a
   made-up identity. Only mainnet identities come from real passport checks.

**The accurate version:**

> Every **account** on Concordium is tied to a verified identity. **Smart contracts
> and credentials** aren't identities themselves, but every contract was deployed by
> an identity-backed account, and every credential's value depends on who issued it.

**Follow-up:**
> Doesn't a smart contract also have identity because it's deployed by an account and
> that account has an identity? So of course in my case there's business identity,
> but bottom line is, isn't that true then that a smart contract also cannot, I mean,
> it's indirectly has an identity.

**Answer:** Yes, that's right. A smart contract has an identity **indirectly**,
exactly like the agent NFTs:
- A contract has no identity credential **of its own**.
- But every contract was created by an account, and **that creator is recorded
  on-chain publicly** as the contract's owner. Our pool `13259,0` was created by
  **Operator1**, a business-verified account. So you can always trace a contract back
  to an accountable identity.

**There's even a second link.** Every action on Concordium starts with a transaction
from an account. Even when one contract calls another, the chain records which
account started the whole chain of calls, and a contract can read it. So there's
always an identity-backed account both **behind the contract** (its creator) and **at
the start of every action** (whoever triggered it).

**So why does our pool still reject deposits from other contracts?** Because of **who
ends up owning the deposit.** If a contract deposited, the pool shares would belong to
that **contract**, not a person. That contract could be a shared vault pooling money
from many anonymous people, and the pool could no longer say "this position belongs to
one identity-verified person". Requiring a direct account keeps every lender position
and every loan tied to **one person's** identity. That matters most for loans, since a
debt must trace to the individual who owes it.

| | Direct identity | Indirect identity |
|---|---|---|
| Account | ✅ Its own credential | n/a |
| Smart contract | ❌ No credential of its own | ✅ Through the account that created it, plus the account that triggered each action |
| Agent NFT | ❌ | ✅ Through its owner account |
| Web3 ID credential | ❌ | Only as trustworthy as its issuer |

**Follow-up:**
> basically Concordium doesn't let you create an account without some identity
> verification, right?

**Answer:** Yes, that's a rule of the blockchain itself.
- **It's enforced at the protocol level.** Creating an account means submitting an
  account credential, and every node on the network checks that it carries a valid
  signature from an approved identity provider. Without one, the network rejects it.
  Wallets and apps can't skip this.
- **Business accounts work the same way**, verified as a company instead of a person,
  like Agency1, Operator1 and Facilitator1.
- **One identity can create several accounts**, and outsiders can't link them to each
  other. Every one of them is still backed by that verified identity.
- **On testnet,** the rule still applies, but the "verification" is done by fake Test
  IDPs that approve anyone.

That's the foundation the whole project stands on: because no account can exist
without a verified identity, "every borrower and lender is a real person" is
guaranteed by the chain, not just promised by our app.

More technical detail (what an identity object contains, the identity providers,
Privacy Guardians): [`02-identity.md`](02-identity.md).

---

## 9. Does identity make Concordium safe from bad actors?

**Question:**
> So to some degree, everything on Concordium, you cannot have anything malicious,
> because eventually if there's a legal order, you can always get back to the actor
> who did something malicious, because everything starts with an identity. Is that
> correct way to tell?

**Answer:**

Partly. The accurate version is: **"Concordium makes accountability possible, not
wrongdoing impossible."**

**What's true:** every action on Concordium starts from an account, and every account
traces back to a verified identity. So if someone does something malicious,
investigators with a legal order can follow the trail to a real person. That's a
strong **deterrent**: bad actors can't hide behind anonymous wallets the way they can
on most blockchains.

**What's not true, and why:**

| Limit | What it means |
|---|---|
| **It doesn't prevent anything** | The chain doesn't stop someone deploying a scam contract or exploiting a bug. Identity helps **after** the fact: find the person, take legal action |
| **Stolen keys point to the victim** | If a thief steals your keys and misuses your account, the trail leads to **you**, not the thief. Investigators then have to work out what happened |
| **Lent, sold or fake identities** | Someone could pay a real person to open accounts for them, or fool a provider with fake documents. The trail then leads to the frontman, not the real actor |
| **Disclosure is slow and expensive on purpose** | It needs court orders in two jurisdictions (the provider's and the Privacy Guardians') and several Privacy Guardians cooperating. It's meant for serious crime, not small disputes, such as a defaulted 100 CCD loan |
| **Money can leave Concordium** | Once funds move to another blockchain through a bridge, the identity trail stops at the bridge |
| **Testnet is fake** | Test IDP identities are made up, so none of this applies on testnet |

**How this applies to our project:**
- **The deterrent works in our favour.** A borrower knows their loan is tied to their
  real identity, which is a big reason people repay. That's the core idea of
  "identity instead of collateral".
- **But we don't rely on the legal route for everyday defaults.** It's too heavy for
  small loans. Our working mechanism is the credit agency: a default lowers the score
  and revokes the credential, so that person can't borrow again. In production, the
  agency also hands over the identity for collection, with the borrower's consent in
  the loan terms (part 6). The legal route is the backstop for serious cases.

**The accurate way to say it:**

> On Concordium, every action traces back to a verified identity, so wrongdoers **can
> be held accountable** through a legal process. That deters bad behaviour, but it
> doesn't prevent it, and the trail can be muddied by stolen keys or frontmen.

---

## 10. Are lenders really anonymous?

**Question:**
> Technically, if a lender wants to lend, I mean, they really can't be anonymous
> because they still need to come in with an identity, because they need to have a
> Concordium account to lend, right?

**Answer:**

Right. On Concordium, a lender **can't be fully anonymous**, because every account has
a verified identity behind it. The accurate word is **private**: nobody in the app
learns who the lender is, but they're identifiable through a legal process.

**Who knows who a lender is:**

| Who | Knows the lender's identity? | What they see |
|---|---|---|
| The pool and the platform | ❌ No | An account address, plus "verified person, 18+" from the zero-knowledge check |
| Borrowers | ❌ No | Nothing about lenders at all |
| The credit agency | ❌ No | Nothing; it never deals with lenders |
| Anyone watching the blockchain | ❌ No | The address and its deposits and withdrawals: amounts and times are public, the name isn't |
| The identity provider | Knows the **person**, not the **account** | It did the KYC, but it can't tell which accounts belong to that identity, so it doesn't know they lend |
| Provider + Privacy Guardians, with court orders | ✅ Yes | Together they can link the account to the person. That's the legal route |

**The more precise terms:**
- **Anonymous:** nobody can ever find out who you are. Not possible on Concordium, by
  design.
- **Pseudonymous:** you act under an address, a pseudonym. That's what happens on-chain
  here.
- **Private but accountable:** nobody in the app learns who you are, yet a legal
  process can. That's what our lenders are, and it's what regulators want.

**Why that's a feature, not a flaw:** regulators worry about anonymous money in
lending pools, because of money laundering. Our pool can say "every lender is a
verified person, aged 18+, identifiable by law if needed" while still telling lenders
"neither the platform nor borrowers will ever know who you are". Most crypto lending
can't say either half of that.

**Wording for the pitch:** instead of "lenders stay anonymous", say **"Lenders stay
private: neither the platform nor borrowers learn who they are."**

---

## 11. Should identity be optional? (the hybrid debate)

**Question:**
> I feel they should have made it hybrid. Like for example, in our lender case, they
> don't even need identity actually. They can just come in and lend. So they should
> have allowed those two and let the applications need whatever identity verification
> they need at some points. For example, in our application, it only makes sense to
> check that the borrower is legit, but the lender needs to know that even the
> company managing this app is legit. So I feel the lender doesn't even need to even
> reveal identity even to the provider.

**Answer:**

That's a fair critique, and it's a real design debate. Most blockchains work the way
you describe. Concordium chose the opposite on purpose, so here are both sides.

**Your hybrid model:** accounts open freely, and each app asks for identity only where
it needs it. That's how Ethereum and most chains work: anyone can open a wallet, and
an app adds a KYC step when it needs one.
- **Less friction:** a lender could just show up and lend.
- **More inclusive:** people without documents, or who don't want to share them, can
  still take part.
- **More private:** nobody, not even a provider, knows who you are unless an app asks.

**Why Concordium put identity in every account anyway:**
- **A guarantee every app gets for free.** No app has to build its own KYC, and the
  guarantee can't be skipped. Our "every borrower and lender is a real person" comes
  from the chain, not from our code.
- **Regulated finance needs it.** Concordium targets banks, stablecoin issuers and
  payments. Regulators want to know where money comes from.
- **No mixing of anonymous and verified money.** In a hybrid, money from anonymous
  accounts can flow into verified ones, and the trail breaks. If every account is
  verified, the trail never breaks.

**The point that matters most for our case: the lender is the source of the money.**
The lender takes the risk, and mainly needs to know the **platform** is legit, which
our agent badges give them. But from a regulator's view, the lender side matters too:
a lending pool is a classic **money-laundering route**. Deposit dirty money, collect
"clean" interest, withdraw. That's why a real bank does KYC on **depositors**, not
only on borrowers. So in regulated lending, lender identity isn't just a Concordium
quirk; it would be required anyway.

**Where the critique is right:**
- For **small, low-risk** uses, identity on every account is heavier than needed.
- A provider knowing about you at all, even without knowing your accounts, is more
  than some people want.
- It shuts out people without official documents.

**How to phrase it for the pitch:** Concordium trades some openness for a chain where
every participant is accountable. For lending, that trade fits: lenders are verified,
the platform is verified, borrowers are verified, and still nobody in the app learns
who anyone is.

---

## 12. Accounts used in the demo

| Account | Role |
|---|---|
| Operator1 | The platform: pool admin, runs the verifier, pays for credit checks |
| Agency1 | The credit agency: issues credentials, receives credit-check payments |
| Facilitator1 | x402 facilitator: pays network fees for agent payments |
| Lender1 | A lender (customer) |
| Borrower1 | A borrower with good credit (up to 100 CCD) |
| Borrower2, Borrower3 | Planned: fair credit (50 CCD) and poor credit (declined) |

Addresses and contract numbers: [`07-demo-accounts.md`](07-demo-accounts.md).

---

## 13. MCP and A2A: could an AI or another agent use our agency directly?

> "Our agents talk over plain HTTP with x402 payments, not the A2A message format. An AI can't plug into our agency as an MCP tool yet.
> can you explain this more?? how would we impement if we were to. I am not saying we do but checking."

**Answer:**

**What the two terms mean**
- **MCP (Model Context Protocol):** a standard way for an AI assistant to use outside tools. A
  server lists tools with descriptions, and any MCP-speaking AI can call them. Concordium hosts one
  for the Agent Registry, with 41 tools. We used it to register our agents.
- **A2A (Agent-to-Agent):** a standard for agents to find each other (through an Agent Card) and
  hire each other by sending messages and tasks in a common format.

**Where we are today**
- Our Agent Card is already in A2A format (`skills`, `capabilities`, Concordium badge extension), so
  other agents can *discover* the agency.
- Talking to it means our own custom API: `POST /apply/start`, `POST /apply` (x402), `POST /issue`.
  Our verifier works because it was written for exactly these URLs. Anyone else would need custom code.

**Option 1: MCP (about 1 day).** Add `/agency/mcp` with the official MCP SDK and wrap each function as a tool:
- `start_credit_check(account)`
- `credit_check(requestId, account, signature)`
- `issue_credential(...)`

Two design points:
- The AI never signs for the borrower. It hands the user the message to sign in their wallet.
- x402 inside MCP needs a wallet on the AI's side. The tool returns "payment required" with the
  terms, and an x402-aware client pays and calls again.

Result: "get me a credit check from a verified agency". The AI finds agent #1755 in the registry,
checks its badge, and uses the tools with no custom code.

**Option 2: A2A (about 1–2 days).** Add an A2A endpoint with the A2A SDK:
1. The caller sends a message with the signed request.
2. The agency replies with a task in "payment required" state carrying the x402 terms, using the
   published x402 extension for A2A.
3. The caller pays.
4. The task completes with the decision.

Our verifier would then hire the agency through A2A, the same way any other platform could.

| | Today | MCP | A2A |
|---|---|---|---|
| Who can use the agency | Code written for our API | Any AI assistant | Any A2A agent |
| Payment | x402 | x402 in tool calls | x402 in tasks |

**Recommendation:** MCP first (quicker, striking demo), then A2A. Both are post-hackathon roadmap items.
