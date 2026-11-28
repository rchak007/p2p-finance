//! # P2P Finance lending pool
//!
//! Lenders deposit CCD anonymously. Borrowers draw against a **tier
//! attestation** signed by the protocol's off-chain verifier, not against
//! collateral.
//!
//! Why an attestation and not the Web3 ID proof itself: Concordium contracts
//! have no host function for zero-knowledge proofs (only ed25519, secp256k1
//! and hashes), so the tier presentation is checked off-chain by
//! `web3id-verifier`, which then signs a short-lived [`Attestation`]. This
//! contract checks that ed25519 signature. See `docs/06-open-questions.md` Q1.
//!
//! Privacy rules this contract keeps:
//! - The attestation carries the **tier only**, never the credential ID.
//!   Everything in a contract call is public, and the credit agency knows
//!   which credential belongs to which person.
//! - Nothing here calls back to the credit agency. An unpaid loan simply
//!   stays on-chain past its `due` time.
//!
//! Hackathon simplifications (deliberate): CCD instead of USDC (contracts
//! cannot hold protocol-level tokens yet), no interest, one open loan per
//! account, losses from defaults are not shared out among lenders.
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
    /// How long a borrower has to repay.
    pub loan_duration: Duration,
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
    pub outstanding: Amount,
    pub tier: u8,
    pub due: Timestamp,
}

#[derive(Serialize, SchemaType, Debug, PartialEq, Eq)]
pub struct PoolView {
    pub admin: AccountAddress,
    pub verifier_key: PublicKeyEd25519,
    pub tier_limits: Vec<Amount>,
    pub loan_duration: Duration,
    pub total_deposits: Amount,
    pub total_outstanding: Amount,
    pub liquidity: Amount,
}

#[derive(Serial, DeserialWithState)]
#[concordium(state_parameter = "S")]
pub struct State<S = StateApi> {
    admin: AccountAddress,
    verifier_key: PublicKeyEd25519,
    tier_limits: Vec<Amount>,
    loan_duration: Duration,
    deposits: StateMap<AccountAddress, Amount, S>,
    loans: StateMap<AccountAddress, Loan, S>,
    used_nonces: StateSet<u64, S>,
    total_deposits: Amount,
    total_outstanding: Amount,
}

#[derive(Serialize, SchemaType, Debug, PartialEq, Eq)]
pub enum Event {
    Deposited { lender: AccountAddress, amount: Amount },
    Withdrawn { lender: AccountAddress, amount: Amount },
    Borrowed { borrower: AccountAddress, amount: Amount, tier: u8, due: Timestamp },
    Repaid { borrower: AccountAddress, amount: Amount, outstanding: Amount },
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
    InsufficientDeposit,
    NoTierLimits,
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

#[init(contract = "p2p-lending", parameter = "InitParams", error = "Error")]
fn init(ctx: &InitContext, state_builder: &mut StateBuilder) -> Result<State, Error> {
    let params: InitParams = ctx.parameter_cursor().get()?;
    ensure!(!params.tier_limits.is_empty(), Error::NoTierLimits);
    Ok(State {
        admin: ctx.init_origin(),
        verifier_key: params.verifier_key,
        tier_limits: params.tier_limits,
        loan_duration: params.loan_duration,
        deposits: state_builder.new_map(),
        loans: state_builder.new_map(),
        used_nonces: state_builder.new_set(),
        total_deposits: Amount::zero(),
        total_outstanding: Amount::zero(),
    })
}

/// Lender supplies CCD to the pool.
#[receive(contract = "p2p-lending", name = "deposit", payable, mutable, enable_logger, error = "Error")]
fn deposit(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    amount: Amount,
    logger: &mut Logger,
) -> Result<(), Error> {
    let lender = sender_account(ctx)?;
    ensure!(amount > Amount::zero(), Error::ZeroAmount);
    let state = host.state_mut();
    *state.deposits.entry(lender).or_insert(Amount::zero()) += amount;
    state.total_deposits += amount;
    logger.log(&Event::Deposited { lender, amount })?;
    Ok(())
}

/// Lender takes CCD back out, limited by their deposit and by what is not
/// currently lent out.
#[receive(contract = "p2p-lending", name = "withdraw", parameter = "Amount", mutable, enable_logger, error = "Error")]
fn withdraw(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger) -> Result<(), Error> {
    let lender = sender_account(ctx)?;
    let amount: Amount = ctx.parameter_cursor().get()?;
    ensure!(amount > Amount::zero(), Error::ZeroAmount);
    ensure!(host.self_balance() >= amount, Error::InsufficientLiquidity);
    {
        let state = host.state_mut();
        let mut dep = state.deposits.get_mut(&lender).ok_or(Error::InsufficientDeposit)?;
        ensure!(*dep >= amount, Error::InsufficientDeposit);
        *dep -= amount;
        state.total_deposits -= amount;
    }
    host.invoke_transfer(&lender, amount)?;
    logger.log(&Event::Withdrawn { lender, amount })?;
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

    let due = now.checked_add(host.state().loan_duration).ok_or(Error::ParseParams)?;
    {
        let state = host.state_mut();
        state.used_nonces.insert(att.nonce);
        let _ = state.loans.insert(borrower, Loan {
            principal: params.amount,
            outstanding: params.amount,
            tier: att.tier,
            due,
        });
        state.total_outstanding += params.amount;
    }
    host.invoke_transfer(&borrower, params.amount)?;
    logger.log(&Event::Borrowed { borrower, amount: params.amount, tier: att.tier, due })?;
    Ok(())
}

/// Borrower pays back, in full or in part. No overpaying.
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
    let outstanding = {
        let mut loan = state.loans.get_mut(&borrower).ok_or(Error::NoLoan)?;
        ensure!(amount <= loan.outstanding, Error::OverRepayment);
        loan.outstanding -= amount;
        loan.outstanding
    };
    state.total_outstanding -= amount;
    if outstanding == Amount::zero() {
        state.loans.remove(&borrower);
    }
    logger.log(&Event::Repaid { borrower, amount, outstanding })?;
    Ok(())
}

#[receive(contract = "p2p-lending", name = "setVerifierKey", parameter = "PublicKeyEd25519", mutable, error = "Error")]
fn set_verifier_key(ctx: &ReceiveContext, host: &mut Host<State>) -> Result<(), Error> {
    ensure_admin(ctx, host)?;
    host.state_mut().verifier_key = ctx.parameter_cursor().get()?;
    Ok(())
}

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
    Ok(PoolView {
        admin: s.admin,
        verifier_key: s.verifier_key,
        tier_limits: s.tier_limits.clone(),
        loan_duration: s.loan_duration,
        total_deposits: s.total_deposits,
        total_outstanding: s.total_outstanding,
        liquidity: host.self_balance(),
    })
}

#[receive(contract = "p2p-lending", name = "loanOf", parameter = "AccountAddress", return_value = "Option<Loan>", error = "Error")]
fn loan_of(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<Loan>, Error> {
    let who: AccountAddress = ctx.parameter_cursor().get()?;
    Ok(host.state().loans.get(&who).map(|l| *l))
}

#[receive(contract = "p2p-lending", name = "depositOf", parameter = "AccountAddress", return_value = "Amount", error = "Error")]
fn deposit_of(ctx: &ReceiveContext, host: &Host<State>) -> Result<Amount, Error> {
    let who: AccountAddress = ctx.parameter_cursor().get()?;
    Ok(host.state().deposits.get(&who).map(|d| *d).unwrap_or(Amount::zero()))
}

/// Returns the exact bytes the verifier has to sign for this attestation, so
/// the verifier service never builds them by hand.
#[receive(contract = "p2p-lending", name = "borrowMessage", parameter = "Attestation", return_value = "Vec<u8>", error = "Error")]
fn borrow_message_view(ctx: &ReceiveContext, _host: &Host<State>) -> Result<Vec<u8>, Error> {
    let att: Attestation = ctx.parameter_cursor().get()?;
    Ok(borrow_message(ctx.self_address(), &att))
}
