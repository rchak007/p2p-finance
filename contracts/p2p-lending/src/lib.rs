//! # P2P Finance lending pool
//!
//! Lenders deposit CCD anonymously and receive pool shares. Borrowers draw
//! against a **tier attestation** signed by the protocol's off-chain verifier,
//! not against collateral, and pay the loan back in equal installments.
//!
//! Why an attestation and not the Web3 ID proof itself: Concordium contracts
//! have no host function for zero-knowledge proofs (only ed25519, secp256k1
//! and hashes), so the tier presentation is checked off-chain by the
//! verifier service, which then signs a short-lived [`Attestation`]. This
//! contract checks that ed25519 signature. See `docs/06-open-questions.md` Q1.
//!
//! Loan terms (set at init):
//! - a flat `interest_bps` on the principal: borrow 100, pay back 105;
//! - repaid in `term / installment_period` equal installments, one due every
//!   `installment_period` after the loan starts (testnet: every 6 hours for
//!   90 days, 360 installments). Paying early or more is always allowed;
//! - no late fees;
//! - once the oldest unpaid installment is `default_after` overdue, anyone may
//!   mark the loan defaulted.
//!
//! Lenders: a deposit mints shares at the current pool value, which is the
//! CCD in the contract plus principal still lent out. Interest paid back
//! raises the pool value, so it is shared by all lenders pro rata.
//!
//! Privacy rules this contract keeps:
//! - The attestation carries the **tier only**, never the credential ID.
//!   Everything in a contract call is public, and the credit agency knows
//!   which credential belongs to which person.
//! - Nothing here calls back to the credit agency. A defaulted loan logs a
//!   public `Defaulted` event; only then does the verifier report that one
//!   credential to the agency.
//!
//! Simplifications (deliberate): CCD instead of a stablecoin (contracts cannot
//! hold protocol-level tokens yet), one open loan per account, defaulted
//! principal stays in the pool value (losses are not written down).
#![no_std]
use concordium_std::*;

/// Domain separator for the signed borrow message, so a verifier signature
/// cannot be replayed for any other purpose.
pub const BORROW_DOMAIN: &[u8] = b"P2PFinance/borrow/v1";

/// What the off-chain verifier signs after checking the borrower's Web3 ID
/// tier presentation.
#[derive(Serialize, SchemaType, Clone, Debug, PartialEq, Eq)]
pub struct Attestation {
    /// The account allowed to use this attestation. Must be the sender.
    pub borrower: AccountAddress,
    /// Tier band proven by the borrower. 0 = not eligible.
    pub tier: u8,
    /// After this time the attestation is useless. Keep it to minutes: the
    /// verifier checked revocation at signing time only.
    pub expiry: Timestamp,
    /// Single use. Chosen by the verifier.
    pub nonce: u64,
}

#[derive(Serialize, SchemaType)]
pub struct InitParams {
    /// Public key of the protocol's attestation verifier.
    pub verifier_key: PublicKeyEd25519,
    /// Maximum loan per tier. `tier_limits[0]` is tier 1, and so on.
    pub tier_limits: Vec<Amount>,
    /// Total length of a loan.
    pub term: Duration,
    /// Time between installments. Must divide `term`.
    pub installment_period: Duration,
    /// Flat interest on the principal, in basis points (500 = 5%).
    pub interest_bps: u32,
    /// How long the oldest unpaid installment may be overdue before the loan
    /// can be marked defaulted.
    pub default_after: Duration,
}

#[derive(Serialize, SchemaType)]
pub struct BorrowParams {
    pub attestation: Attestation,
    pub signature: SignatureEd25519,
    pub amount: Amount,
}

#[derive(Serialize, SchemaType, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Loan {
    pub principal: Amount,
    /// Principal plus interest: everything the borrower pays over the loan.
    pub total_due: Amount,
    /// Paid so far.
    pub repaid: Amount,
    pub tier: u8,
    pub start: Timestamp,
    pub installment_period: Duration,
    pub installments: u32,
    /// Attestation nonce. Public and meaningless on its own; the verifier uses
    /// it to find the credential if, and only if, the loan defaults.
    pub nonce: u64,
    pub defaulted: bool,
}

fn mul_div(a: u64, b: u64, c: u64) -> u64 { (u128::from(a) * u128::from(b) / u128::from(c)) as u64 }

impl Loan {
    pub fn remaining(&self) -> Amount { self.total_due - self.repaid }

    /// Cumulative amount due after `k` installments (rounded down; the last
    /// one is exactly `total_due`).
    pub fn due_after(&self, k: u32) -> Amount {
        let k = k.min(self.installments);
        Amount::from_micro_ccd(mul_div(self.total_due.micro_ccd, u64::from(k), u64::from(self.installments)))
    }

    /// When installment `k` (1-based) falls due.
    pub fn deadline(&self, k: u32) -> Timestamp {
        Timestamp::from_timestamp_millis(
            self.start.timestamp_millis() + self.installment_period.millis() * u64::from(k),
        )
    }

    /// Installments whose deadline has passed at `now`.
    pub fn installments_passed(&self, now: Timestamp) -> u32 {
        if now <= self.start {
            return 0;
        }
        let n = (now.timestamp_millis() - self.start.timestamp_millis()) / self.installment_period.millis();
        n.min(u64::from(self.installments)) as u32
    }

    /// Amount that should have been paid by `now`, minus what was paid.
    pub fn arrears(&self, now: Timestamp) -> Amount {
        let due = self.due_after(self.installments_passed(now));
        if due > self.repaid { due - self.repaid } else { Amount::zero() }
    }

    /// The first installment not yet fully covered by repayments.
    pub fn next_installment(&self) -> u32 {
        // Start from the real-number estimate and step to the exact answer.
        let mut k = mul_div(self.repaid.micro_ccd, u64::from(self.installments), self.total_due.micro_ccd) as u32;
        while k < self.installments && self.due_after(k + 1) <= self.repaid {
            k += 1;
        }
        while k > 0 && self.due_after(k) > self.repaid {
            k -= 1;
        }
        (k + 1).min(self.installments)
    }

    /// True once the oldest unpaid installment is `default_after` overdue.
    pub fn default_reached(&self, now: Timestamp, default_after: Duration) -> bool {
        if self.remaining() == Amount::zero() {
            return false;
        }
        let oldest = self.deadline(self.next_installment());
        now.timestamp_millis() >= oldest.timestamp_millis() + default_after.millis()
    }

    /// Share of `paid` that counts as principal (the rest is interest).
    pub fn principal_part(&self, paid: Amount) -> Amount {
        if paid >= self.total_due {
            return self.principal;
        }
        Amount::from_micro_ccd(mul_div(paid.micro_ccd, self.principal.micro_ccd, self.total_due.micro_ccd))
    }
}

/// What the frontend shows a borrower.
#[derive(Serialize, SchemaType, Debug, PartialEq, Eq)]
pub struct LoanStatus {
    pub loan: Loan,
    pub remaining: Amount,
    /// Overdue right now (0 when on schedule).
    pub arrears: Amount,
    /// The next installment the borrower has not yet covered.
    pub next_installment: u32,
    pub next_deadline: Timestamp,
    /// Paying this now brings the loan up to and including `next_installment`.
    pub to_next_installment: Amount,
    pub installments_passed: u32,
    pub can_be_defaulted: bool,
}

#[derive(Serialize, SchemaType, Debug, PartialEq, Eq)]
pub struct LenderPosition {
    pub shares: u64,
    /// What the shares are worth now.
    pub value: Amount,
}

#[derive(Serialize, SchemaType, Debug, PartialEq, Eq)]
pub struct PoolView {
    pub admin: AccountAddress,
    pub verifier_key: PublicKeyEd25519,
    pub tier_limits: Vec<Amount>,
    pub term: Duration,
    pub installment_period: Duration,
    pub interest_bps: u32,
    pub default_after: Duration,
    pub total_shares: u64,
    /// Principal lent out and not yet paid back.
    pub outstanding_principal: Amount,
    /// CCD the contract holds: what can be borrowed or withdrawn now.
    pub liquidity: Amount,
    /// liquidity + outstanding_principal.
    pub pool_value: Amount,
    pub open_loans: u32,
}

#[derive(Serial, DeserialWithState)]
#[concordium(state_parameter = "S")]
pub struct State<S = StateApi> {
    admin: AccountAddress,
    verifier_key: PublicKeyEd25519,
    tier_limits: Vec<Amount>,
    term: Duration,
    installment_period: Duration,
    interest_bps: u32,
    default_after: Duration,
    shares: StateMap<AccountAddress, u64, S>,
    total_shares: u64,
    loans: StateMap<AccountAddress, Loan, S>,
    open_loans: u32,
    used_nonces: StateSet<u64, S>,
    outstanding_principal: Amount,
}

#[derive(Serialize, SchemaType, Debug, PartialEq, Eq)]
pub enum Event {
    Deposited { lender: AccountAddress, amount: Amount, shares: u64 },
    Withdrawn { lender: AccountAddress, amount: Amount, shares: u64 },
    Borrowed {
        borrower: AccountAddress,
        amount: Amount,
        total_due: Amount,
        tier: u8,
        installments: u32,
        nonce: u64,
    },
    Repaid { borrower: AccountAddress, amount: Amount, remaining: Amount },
    Defaulted { borrower: AccountAddress, nonce: u64, remaining: Amount },
}

#[derive(Debug, PartialEq, Eq, Reject, Serialize, SchemaType)]
pub enum Error {
    #[from(ParseError)]
    ParseParams,
    Unauthorized,
    OnlyAccount,
    InvalidSignature,
    AttestationExpired,
    WrongBorrower,
    NonceUsed,
    TierNotEligible,
    AmountOverLimit,
    ZeroAmount,
    LoanAlreadyOpen,
    InsufficientLiquidity,
    NoLoan,
    OverRepayment,
    InsufficientShares,
    NoTierLimits,
    BadSchedule,
    NotInDefault,
    AlreadyDefaulted,
    TransferFailed,
    LogFull,
    LogMalformed,
}

impl From<TransferError> for Error {
    fn from(_: TransferError) -> Self { Error::TransferFailed }
}

impl From<LogError> for Error {
    fn from(e: LogError) -> Self {
        match e {
            LogError::Full => Error::LogFull,
            LogError::Malformed => Error::LogMalformed,
        }
    }
}

/// The exact bytes the verifier must sign. Bound to this contract instance so
/// a signature for one pool cannot be used at another.
pub fn borrow_message(contract: ContractAddress, attestation: &Attestation) -> Vec<u8> {
    let mut msg = Vec::new();
    msg.extend_from_slice(BORROW_DOMAIN);
    msg.extend_from_slice(&to_bytes(&contract));
    msg.extend_from_slice(&to_bytes(attestation));
    msg
}

/// Principal plus flat interest.
pub fn total_due(principal: Amount, interest_bps: u32) -> Amount {
    principal + Amount::from_micro_ccd(mul_div(principal.micro_ccd, u64::from(interest_bps), 10_000))
}

fn sender_account(ctx: &ReceiveContext) -> Result<AccountAddress, Error> {
    match ctx.sender() {
        Address::Account(a) => Ok(a),
        Address::Contract(_) => Err(Error::OnlyAccount),
    }
}

fn ensure_admin(ctx: &ReceiveContext, host: &Host<State>) -> Result<(), Error> {
    ensure!(ctx.sender().matches_account(&host.state().admin), Error::Unauthorized);
    Ok(())
}

fn status(loan: &Loan, now: Timestamp, default_after: Duration) -> LoanStatus {
    let next = loan.next_installment();
    LoanStatus {
        loan: *loan,
        remaining: loan.remaining(),
        arrears: loan.arrears(now),
        next_installment: next,
        next_deadline: loan.deadline(next),
        to_next_installment: loan.due_after(next) - loan.repaid,
        installments_passed: loan.installments_passed(now),
        can_be_defaulted: !loan.defaulted && loan.default_reached(now, default_after),
    }
}

#[init(contract = "p2p-lending", parameter = "InitParams", error = "Error")]
fn init(ctx: &InitContext, state_builder: &mut StateBuilder) -> Result<State, Error> {
    let p: InitParams = ctx.parameter_cursor().get()?;
    ensure!(!p.tier_limits.is_empty(), Error::NoTierLimits);
    let period = p.installment_period.millis();
    ensure!(period > 0 && p.term.millis() >= period && p.term.millis() % period == 0, Error::BadSchedule);
    ensure!(p.term.millis() / period <= u64::from(u32::MAX), Error::BadSchedule);
    Ok(State {
        admin: ctx.init_origin(),
        verifier_key: p.verifier_key,
        tier_limits: p.tier_limits,
        term: p.term,
        installment_period: p.installment_period,
        interest_bps: p.interest_bps,
        default_after: p.default_after,
        shares: state_builder.new_map(),
        total_shares: 0,
        loans: state_builder.new_map(),
        open_loans: 0,
        used_nonces: state_builder.new_set(),
        outstanding_principal: Amount::zero(),
    })
}

/// Lender supplies CCD and receives shares at the current pool value.
#[receive(contract = "p2p-lending", name = "deposit", payable, mutable, enable_logger, error = "Error")]
fn deposit(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    amount: Amount,
    logger: &mut Logger,
) -> Result<(), Error> {
    let lender = sender_account(ctx)?;
    ensure!(amount > Amount::zero(), Error::ZeroAmount);
    // self_balance already includes `amount`.
    let value_before = host.self_balance() - amount + host.state().outstanding_principal;
    let state = host.state_mut();
    let shares = if state.total_shares == 0 || value_before == Amount::zero() {
        amount.micro_ccd
    } else {
        mul_div(amount.micro_ccd, state.total_shares, value_before.micro_ccd)
    };
    ensure!(shares > 0, Error::ZeroAmount);
    *state.shares.entry(lender).or_insert(0) += shares;
    state.total_shares += shares;
    logger.log(&Event::Deposited { lender, amount, shares })?;
    Ok(())
}

/// Lender takes CCD out. Burns the shares worth `amount` (rounded up), and is
/// limited by what is not currently lent out.
#[receive(contract = "p2p-lending", name = "withdraw", parameter = "Amount", mutable, enable_logger, error = "Error")]
fn withdraw(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger) -> Result<(), Error> {
    let lender = sender_account(ctx)?;
    let amount: Amount = ctx.parameter_cursor().get()?;
    ensure!(amount > Amount::zero(), Error::ZeroAmount);
    let balance = host.self_balance();
    ensure!(balance >= amount, Error::InsufficientLiquidity);
    let value = (balance + host.state().outstanding_principal).micro_ccd;
    let shares = {
        let state = host.state_mut();
        let total = u128::from(state.total_shares);
        let burn = (u128::from(amount.micro_ccd) * total).div_ceil(u128::from(value)) as u64;
        let mut held = state.shares.get_mut(&lender).ok_or(Error::InsufficientShares)?;
        ensure!(*held >= burn, Error::InsufficientShares);
        *held -= burn;
        let now_empty = *held == 0;
        drop(held);
        if now_empty {
            state.shares.remove(&lender);
        }
        state.total_shares -= burn;
        burn
    };
    host.invoke_transfer(&lender, amount)?;
    logger.log(&Event::Withdrawn { lender, amount, shares })?;
    Ok(())
}

/// Borrower draws a loan by presenting a verifier-signed tier attestation.
#[receive(
    contract = "p2p-lending",
    name = "borrow",
    parameter = "BorrowParams",
    mutable,
    enable_logger,
    crypto_primitives,
    error = "Error"
)]
fn borrow(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
    crypto_primitives: &impl HasCryptoPrimitives,
) -> Result<(), Error> {
    let borrower = sender_account(ctx)?;
    let params: BorrowParams = ctx.parameter_cursor().get()?;
    let att = &params.attestation;
    let now = ctx.metadata().slot_time();

    // 1. The verifier really signed this, for this contract.
    let msg = borrow_message(ctx.self_address(), att);
    ensure!(
        crypto_primitives.verify_ed25519_signature(host.state().verifier_key, params.signature, &msg),
        Error::InvalidSignature
    );
    // 2. Fresh, meant for this sender, never used before.
    ensure!(now < att.expiry, Error::AttestationExpired);
    ensure!(att.borrower == borrower, Error::WrongBorrower);
    ensure!(!host.state().used_nonces.contains(&att.nonce), Error::NonceUsed);
    // 3. Tier allows this amount.
    ensure!(att.tier >= 1, Error::TierNotEligible);
    let limit = *host
        .state()
        .tier_limits
        .get(usize::from(att.tier - 1))
        .ok_or(Error::TierNotEligible)?;
    ensure!(params.amount > Amount::zero(), Error::ZeroAmount);
    ensure!(params.amount <= limit, Error::AmountOverLimit);
    // 4. Pool state allows it.
    ensure!(host.state().loans.get(&borrower).is_none(), Error::LoanAlreadyOpen);
    ensure!(host.self_balance() >= params.amount, Error::InsufficientLiquidity);

    let loan = {
        let s = host.state();
        Loan {
            principal: params.amount,
            total_due: total_due(params.amount, s.interest_bps),
            repaid: Amount::zero(),
            tier: att.tier,
            start: now,
            installment_period: s.installment_period,
            installments: (s.term.millis() / s.installment_period.millis()) as u32,
            nonce: att.nonce,
            defaulted: false,
        }
    };
    {
        let state = host.state_mut();
        state.used_nonces.insert(att.nonce);
        let _ = state.loans.insert(borrower, loan);
        state.open_loans += 1;
        state.outstanding_principal += params.amount;
    }
    host.invoke_transfer(&borrower, params.amount)?;
    logger.log(&Event::Borrowed {
        borrower,
        amount: params.amount,
        total_due: loan.total_due,
        tier: att.tier,
        installments: loan.installments,
        nonce: att.nonce,
    })?;
    Ok(())
}

/// Borrower pays any amount up to what remains: one installment, the arrears,
/// or the whole loan. The loan closes when fully paid.
#[receive(contract = "p2p-lending", name = "repay", payable, mutable, enable_logger, error = "Error")]
fn repay(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    amount: Amount,
    logger: &mut Logger,
) -> Result<(), Error> {
    let borrower = sender_account(ctx)?;
    ensure!(amount > Amount::zero(), Error::ZeroAmount);
    let state = host.state_mut();
    let (principal_paid, remaining) = {
        let mut loan = state.loans.get_mut(&borrower).ok_or(Error::NoLoan)?;
        ensure!(amount <= loan.remaining(), Error::OverRepayment);
        let before = loan.principal_part(loan.repaid);
        loan.repaid += amount;
        (loan.principal_part(loan.repaid) - before, loan.remaining())
    };
    state.outstanding_principal -= principal_paid;
    if remaining == Amount::zero() {
        state.loans.remove(&borrower);
        state.open_loans -= 1;
    }
    logger.log(&Event::Repaid { borrower, amount, remaining })?;
    Ok(())
}

/// Anyone may mark a loan defaulted once its oldest unpaid installment is
/// `default_after` overdue. The public `Defaulted` event is what the verifier
/// acts on, so every report to the credit agency matches a default anyone can
/// check. A defaulted loan can still be repaid.
#[receive(contract = "p2p-lending", name = "markDefault", parameter = "AccountAddress", mutable, enable_logger, error = "Error")]
fn mark_default(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger) -> Result<(), Error> {
    let borrower: AccountAddress = ctx.parameter_cursor().get()?;
    let now = ctx.metadata().slot_time();
    let state = host.state_mut();
    let default_after = state.default_after;
    let mut loan = state.loans.get_mut(&borrower).ok_or(Error::NoLoan)?;
    ensure!(!loan.defaulted, Error::AlreadyDefaulted);
    ensure!(loan.default_reached(now, default_after), Error::NotInDefault);
    loan.defaulted = true;
    let event = Event::Defaulted { borrower, nonce: loan.nonce, remaining: loan.remaining() };
    drop(loan);
    logger.log(&event)?;
    Ok(())
}

#[receive(contract = "p2p-lending", name = "setVerifierKey", parameter = "PublicKeyEd25519", mutable, error = "Error")]
fn set_verifier_key(ctx: &ReceiveContext, host: &mut Host<State>) -> Result<(), Error> {
    ensure_admin(ctx, host)?;
    host.state_mut().verifier_key = ctx.parameter_cursor().get()?;
    Ok(())
}

/// Changes the per-tier limits for new loans. Open loans keep their terms.
#[receive(contract = "p2p-lending", name = "setTierLimits", parameter = "Vec<Amount>", mutable, error = "Error")]
fn set_tier_limits(ctx: &ReceiveContext, host: &mut Host<State>) -> Result<(), Error> {
    ensure_admin(ctx, host)?;
    let limits: Vec<Amount> = ctx.parameter_cursor().get()?;
    ensure!(!limits.is_empty(), Error::NoTierLimits);
    host.state_mut().tier_limits = limits;
    Ok(())
}

#[receive(contract = "p2p-lending", name = "view", return_value = "PoolView", error = "Error")]
fn view(_ctx: &ReceiveContext, host: &Host<State>) -> Result<PoolView, Error> {
    let s = host.state();
    let liquidity = host.self_balance();
    Ok(PoolView {
        admin: s.admin,
        verifier_key: s.verifier_key,
        tier_limits: s.tier_limits.clone(),
        term: s.term,
        installment_period: s.installment_period,
        interest_bps: s.interest_bps,
        default_after: s.default_after,
        total_shares: s.total_shares,
        outstanding_principal: s.outstanding_principal,
        liquidity,
        pool_value: liquidity + s.outstanding_principal,
        open_loans: s.open_loans,
    })
}

/// The stored loan. The verifier reads this (nonce, defaulted).
#[receive(contract = "p2p-lending", name = "loanOf", parameter = "AccountAddress", return_value = "Option<Loan>", error = "Error")]
fn loan_of(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<Loan>, Error> {
    let who: AccountAddress = ctx.parameter_cursor().get()?;
    Ok(host.state().loans.get(&who).map(|l| *l))
}

/// The loan with its schedule worked out as of now. The frontend reads this.
#[receive(contract = "p2p-lending", name = "loanStatus", parameter = "AccountAddress", return_value = "Option<LoanStatus>", error = "Error")]
fn loan_status(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<LoanStatus>, Error> {
    let who: AccountAddress = ctx.parameter_cursor().get()?;
    let now = ctx.metadata().slot_time();
    let default_after = host.state().default_after;
    Ok(host.state().loans.get(&who).map(|l| status(&l, now, default_after)))
}

#[receive(contract = "p2p-lending", name = "depositOf", parameter = "AccountAddress", return_value = "LenderPosition", error = "Error")]
fn deposit_of(ctx: &ReceiveContext, host: &Host<State>) -> Result<LenderPosition, Error> {
    let who: AccountAddress = ctx.parameter_cursor().get()?;
    let s = host.state();
    let shares = s.shares.get(&who).map(|d| *d).unwrap_or(0);
    let value = if s.total_shares == 0 {
        Amount::zero()
    } else {
        let pool = (host.self_balance() + s.outstanding_principal).micro_ccd;
        Amount::from_micro_ccd(mul_div(shares, pool, s.total_shares))
    };
    Ok(LenderPosition { shares, value })
}

/// Returns the exact bytes the verifier has to sign for this attestation, so
/// the verifier service never builds them by hand.
#[receive(contract = "p2p-lending", name = "borrowMessage", parameter = "Attestation", return_value = "Vec<u8>", error = "Error")]
fn borrow_message_view(ctx: &ReceiveContext, _host: &Host<State>) -> Result<Vec<u8>, Error> {
    let att: Attestation = ctx.parameter_cursor().get()?;
    Ok(borrow_message(ctx.self_address(), &att))
}
