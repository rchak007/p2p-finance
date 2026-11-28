# The Concordium identity layer

Background reference. Read this if you need to reason about what can and cannot be
proved, or what an identity object actually contains.

## Three distinct things, often conflated

| Layer | What it is | Where it lives |
|---|---|---|
| **Identity object** (identity credential) | The verified attribute set signed by an identity provider | **Off-chain, in the user's wallet only** |
| **Account credential** | Cryptographic commitments to those attributes plus a zero-knowledge proof of validity | On-chain |
| **Account** | An address that holds funds and sends transactions | On-chain |

"Concordium ID" (also Base ID or Core ID) is the name of the *system*. The identity
object is the *artifact*. One identity object can back many account credentials, and
each account credential yields one account.

The raw attributes never go on chain. What goes on chain is commitments plus a proof
that a valid identity provider signed something consistent with them.

## How a user gets one

1. The user picks an identity provider in their wallet.
2. The wallet generates keys and an identity-object request.
3. The provider runs KYC: document capture (passport, national ID, driving licence),
   then a **liveness/selfie check** to confirm the document holder is present.
4. The provider signs the identity object and returns it **to the wallet**.
5. The wallet derives account credentials from it and deploys them on chain.

The identity provider is the party verifying the information. Concordium itself does
not; nor does the chain. **There is no biometric field in the identity object** — the
selfie and liveness artefacts stay with the provider.

## The identity providers

| Provider | Focus |
|---|---|
| **Notabene** | Travel Rule / crypto regulation compliance |
| **Digital Trust Solutions (DTS)** | General-purpose, selfie biometrics, African ID expansion |
| **Global FinReg** | Corporate / business identity (added Aug 2024) |

## What an identity object contains

**Mandatory (individual):** `firstName`, `lastName`, `dob`, `idDocType`,
`nationality`, and at least one of `idDocNo` / `nationalIdNo`.

**Optional:** `sex`, `countryOfResidence`, `idDocIssuer`, `idDocIssuedAt`,
`idDocExpiresAt`, `taxIdNo`.

**Company set (Global FinReg):** `legalName`, `legalCountry`, `businessNumber`,
`lei`, `registrationAuth`.

`idDocType` values: `0` = n/a, `1` = passport, `2` = national ID card,
`3` = driving licence, `4` = immigration card — or an eID string:
`DK:MITID`, `SE:BANKID`, `NO:BANKID`, `NO:VIPPS`, `FI:TRUSTNETWORK`, `NL:DIGID`,
`NL:IDIN`, `BE:EID`, `ITSME`, `SOFORT`.

So yes: a passport-based identity carries the passport number as `idDocNo`. It is
committed, not published — a verifier can be asked to prove a predicate over it
without learning it.

## Many accounts, one identity — and why they are unlinkable

One identity object can back many accounts, and those accounts cannot be correlated
on chain. The mechanism is the **Pointcheval–Sanders randomizable signature**: each
account credential carries a freshly randomised version of the provider's signature,
so two credentials from the same identity are not comparable to an observer.

This is what makes "one shopping agent account, one financial agent account, one
healthcare agent account, all backed by the same verified human" possible without
those three being publicly linked.

It is also the source of hard problem 1 in `01-project.md`: a defaulter can open a
fresh account, and nothing *on chain* links it to the old one. Only the credit agency
can see through it.

## Privacy Guardians

Formerly called "anonymity revokers". Disclosure of the identity behind an account
requires:

- a court order in the **Privacy Guardian's** jurisdiction, **and**
- a court order in the **identity provider's** jurisdiction, **and**
- multiple Privacy Guardians cooperating to decrypt the Public Holder Identifier.

Deliberately expensive. It is a legal route for serious crime, not an enforcement
mechanism for a small defaulted loan.

## Web3 ID — a separate system

Web3 ID is Concordium's verifiable-credential system. It is **not** the identity
layer and does not prove personhood.

| | Concordium ID | Web3 ID |
|---|---|---|
| Answers | Is a real legal person behind this? | What is this person authorised to be? |
| Issuer | One of three regulated identity providers | Anyone who deploys a registry contract |
| Mandatory | Yes — no account exists without it | No |
| In this project | Proves the borrower is real | Carries the credit tier |

Anyone can deploy an issuer: a registry contract plus a keypair. The critical
property:

> **Web3 ID creates no trust, it only transports it.**

A credential you issue to yourself proves nothing — it is a self-signed certificate.
Its value is entirely inherited from whoever signs it, and **the verifier decides
which issuers count**. That is a policy decision, not a cryptographic one.

This is exactly why the credit agency has to be a genuinely separate party with a
verifiable badge, not a module inside the protocol. The badge is what lets a lender
decide the issuer counts without having to take anyone's word for it.

## Sources

- [Identity framework on Concordium](https://docs.concordium.com/en/mainnet/learn/identity/index.html) — providers, Privacy Guardians, disclosure
- [ID attributes reference](https://docs.concordium.com/en/mainnet/technical-reference/id-attributes-reference.html) — the full attribute list and formats
- [Selecting an identity provider](https://docs.concordium.com/en/mainnet/docs/concordium-id/verify-and-access/select-identity-provider.html)
- [Managing and Using Identities in Concordium](https://medium.com/concordium/managing-and-using-identities-in-concordium-86c3303b905) — the Pointcheval–Sanders signature and unlinkability
- [Identity on Concordium (Web3 ID)](https://developers.concordium.com/en/mainnet/net/web3-id/index.html)
- [`concordium-base` credential verification](https://docs.rs/crate/concordium_base/latest/source/src/id/chain.rs) and [issuance](https://github.com/Concordium/concordium-base/blob/main/idiss/src/lib.rs)
