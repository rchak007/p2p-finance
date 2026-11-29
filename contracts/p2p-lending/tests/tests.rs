//! Integration tests: run the compiled wasm module in the
//! concordium-smart-contract-testing chain, with real ed25519 attestations.
use concordium_smart_contract_testing::*;
use concordium_std::{PublicKeyEd25519, SignatureEd25519};
use ed25519_dalek::{Signer as _, SigningKey};
use p2p_lending::*;

const ADMIN: AccountAddress = AccountAddress([1u8; 32]);
const LENDER: AccountAddress = AccountAddress([2u8; 32]);
const BORROWER: AccountAddress = AccountAddress([3u8; 32]);
const SIGNER: Signer = Signer::with_one_key();
const INIT_CCD: u64 = 10_000;

struct Env {
    chain: Chain,
    pool: ContractAddress,
    verifier: SigningKey,
}

fn verifier_key() -> SigningKey { SigningKey::from_bytes(&[7u8; 32]) }

fn setup() -> Env {
    let mut chain = Chain::new();
    for a in [ADMIN, LENDER, BORROWER] {
        chain.create_account(Account::new(a, Amount::from_ccd(INIT_CCD)));
    }
    let module = module_load_v1("concordium-out/module.wasm.v1").expect("module built");
    let deployment = chain.module_deploy_v1(SIGNER, ADMIN, module).expect("deploys");
    let verifier = verifier_key();
    let params = InitParams {
        verifier_key: PublicKeyEd25519(verifier.verifying_key().to_bytes()),
        // tier 1 = 100 CCD, tier 2 = 500 CCD, tier 3 = 1000 CCD
        tier_limits: vec![Amount::from_ccd(100), Amount::from_ccd(500), Amount::from_ccd(1000)],
        loan_duration: Duration::from_days(30),
        late_fee_bps: 500, // 5% of principal per late month
    };
    let init = chain
        .contract_init(SIGNER, ADMIN, Energy::from(10_000), InitContractPayload {
            amount: Amount::zero(),
            mod_ref: deployment.module_reference,
            init_name: OwnedContractName::new_unchecked("init_p2p-lending".into()),
            param: OwnedParameter::from_serial(&params).unwrap(),
        })
        .expect("init");
    Env { chain, pool: init.contract_address, verifier }
}

fn update<P: concordium_std::Serial>(
    env: &mut Env,
    who: AccountAddress,
    entry: &str,
    amount: Amount,
    param: &P,
) -> Result<ContractInvokeSuccess, ContractInvokeError> {
    env.chain.contract_update(SIGNER, who, Address::Account(who), Energy::from(20_000), UpdateContractPayload {
        amount,
        address: env.pool,
        receive_name: OwnedReceiveName::new_unchecked(format!("p2p-lending.{entry}")),
        message: OwnedParameter::from_serial(param).unwrap(),
    })
}

fn view<P: concordium_std::Serial, R: concordium_std::Deserial>(env: &Env, entry: &str, param: &P) -> R {
    env.chain
        .contract_invoke(ADMIN, Address::Account(ADMIN), Energy::from(20_000), UpdateContractPayload {
            amount: Amount::zero(),
            address: env.pool,
            receive_name: OwnedReceiveName::new_unchecked(format!("p2p-lending.{entry}")),
            message: OwnedParameter::from_serial(param).unwrap(),
        })
        .expect("view")
        .parse_return_value()
        .expect("parse")
}

fn reject(r: Result<ContractInvokeSuccess, ContractInvokeError>) -> Error {
    r.expect_err("should reject").parse_return_value().expect("contract error")
}

fn attestation(borrower: AccountAddress, tier: u8, nonce: u64) -> Attestation {
    Attestation { borrower, tier, expiry: Timestamp::from_timestamp_millis(60_000), nonce }
}

fn sign(env: &Env, key: &SigningKey, att: &Attestation) -> SignatureEd25519 {
    SignatureEd25519(key.sign(&borrow_message(env.pool, att)).to_bytes())
}

fn borrow_params(env: &Env, att: Attestation, amount: u64) -> BorrowParams {
    let signature = sign(env, &env.verifier, &att);
    BorrowParams { attestation: att, signature, amount: Amount::from_ccd(amount) }
}

fn funded() -> Env {
    let mut env = setup();
    update(&mut env, LENDER, "deposit", Amount::from_ccd(2_000), &()).expect("deposit");
    env
}

#[test]
fn full_loan_cycle() {
    let mut env = funded();
    assert_eq!(view::<_, Amount>(&env, "depositOf", &LENDER), Amount::from_ccd(2_000));

    let p = borrow_params(&env, attestation(BORROWER, 2, 1), 400);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    assert_eq!(env.chain.contract_balance(env.pool), Some(Amount::from_ccd(1_600)));

    let loan: Option<Loan> = view(&env, "loanOf", &BORROWER);
    let loan = loan.expect("loan open");
    assert_eq!(loan.outstanding, Amount::from_ccd(400));
    assert_eq!(loan.tier, 2);

    update(&mut env, BORROWER, "repay", Amount::from_ccd(150), &()).expect("partial repay");
    update(&mut env, BORROWER, "repay", Amount::from_ccd(250), &()).expect("final repay");
    assert_eq!(view::<_, Option<Loan>>(&env, "loanOf", &BORROWER), None);

    let pool: PoolView = view(&env, "view", &());
    assert_eq!(pool.total_outstanding, Amount::zero());
    assert_eq!(pool.liquidity, Amount::from_ccd(2_000));

    update(&mut env, LENDER, "withdraw", Amount::zero(), &Amount::from_ccd(2_000)).expect("withdraw");
    assert_eq!(env.chain.contract_balance(env.pool), Some(Amount::zero()));
}

#[test]
fn borrow_message_view_matches_library() {
    let env = setup();
    let att = attestation(BORROWER, 1, 9);
    let bytes: Vec<u8> = view(&env, "borrowMessage", &att);
    assert_eq!(bytes, borrow_message(env.pool, &att));
}

#[test]
fn rejects_signature_from_wrong_key() {
    let mut env = funded();
    let att = attestation(BORROWER, 3, 1);
    let forged = sign(&env, &SigningKey::from_bytes(&[9u8; 32]), &att);
    let p = BorrowParams { attestation: att, signature: forged, amount: Amount::from_ccd(10) };
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::InvalidSignature);
}

#[test]
fn rejects_tampered_tier() {
    let mut env = funded();
    let mut p = borrow_params(&env, attestation(BORROWER, 1, 1), 50);
    p.attestation.tier = 3; // signature was over tier 1
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::InvalidSignature);
}

#[test]
fn rejects_someone_else_using_the_attestation() {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 2, 1), 50);
    assert_eq!(reject(update(&mut env, LENDER, "borrow", Amount::zero(), &p)), Error::WrongBorrower);
}

#[test]
fn rejects_expired_attestation() {
    let mut env = funded();
    env.chain.tick_block_time(Duration::from_seconds(120)).unwrap();
    let p = borrow_params(&env, attestation(BORROWER, 2, 1), 50);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::AttestationExpired);
}

#[test]
fn rejects_nonce_replay() {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 2, 42), 50);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("first borrow");
    update(&mut env, BORROWER, "repay", Amount::from_ccd(50), &()).expect("repay");
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::NonceUsed);
}

#[test]
fn enforces_tier_limits() {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 1, 1), 101);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::AmountOverLimit);
    let p = borrow_params(&env, attestation(BORROWER, 0, 2), 1);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::TierNotEligible);
    let p = borrow_params(&env, attestation(BORROWER, 4, 3), 1);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::TierNotEligible);
}

#[test]
fn one_open_loan_per_account() {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 2, 1), 50);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    let p = borrow_params(&env, attestation(BORROWER, 2, 2), 50);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::LoanAlreadyOpen);
}

#[test]
fn cannot_borrow_more_than_pool_holds() {
    let mut env = setup();
    update(&mut env, LENDER, "deposit", Amount::from_ccd(30), &()).expect("deposit");
    let p = borrow_params(&env, attestation(BORROWER, 1, 1), 50);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::InsufficientLiquidity);
}

#[test]
fn lender_cannot_withdraw_lent_out_funds_or_others_deposits() {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 3, 1), 1_000);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    let r = update(&mut env, LENDER, "withdraw", Amount::zero(), &Amount::from_ccd(1_500));
    assert_eq!(reject(r), Error::InsufficientLiquidity);
    let r = update(&mut env, BORROWER, "withdraw", Amount::zero(), &Amount::from_ccd(1));
    assert_eq!(reject(r), Error::InsufficientDeposit);
}

#[test]
fn cannot_overpay_or_repay_without_loan() {
    let mut env = funded();
    assert_eq!(reject(update(&mut env, BORROWER, "repay", Amount::from_ccd(1), &())), Error::NoLoan);
    let p = borrow_params(&env, attestation(BORROWER, 1, 1), 50);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    assert_eq!(reject(update(&mut env, BORROWER, "repay", Amount::from_ccd(51), &())), Error::OverRepayment);
}

#[test]
fn only_admin_changes_settings() {
    let mut env = setup();
    let new_key = PublicKeyEd25519([1u8; 32]);
    assert_eq!(reject(update(&mut env, LENDER, "setVerifierKey", Amount::zero(), &new_key)), Error::Unauthorized);
    update(&mut env, ADMIN, "setVerifierKey", Amount::zero(), &new_key).expect("admin sets key");
    let pool: PoolView = view(&env, "view", &());
    assert_eq!(pool.verifier_key, new_key);
}

fn tick_days(env: &mut Env, days: u64) { env.chain.tick_block_time(Duration::from_days(days)).unwrap(); }

fn borrowed(principal: u64) -> Env {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 3, 77), principal);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    env
}

fn loan(env: &Env) -> Loan { view::<_, Option<Loan>>(env, "loanOf", &BORROWER).expect("loan open") }

#[test]
fn late_fees_accrue_one_per_month_up_to_three() {
    let mut env = borrowed(400); // fee = 20 CCD per late month, loan due at day 30
    tick_days(&mut env, 30);
    assert_eq!(loan(&env).fees_owed, Amount::zero(), "on the due date itself, no fee");
    tick_days(&mut env, 1);
    assert_eq!(loan(&env).fees_owed, Amount::from_ccd(20), "month 1");
    tick_days(&mut env, 30);
    assert_eq!(loan(&env).fees_owed, Amount::from_ccd(40), "month 2");
    tick_days(&mut env, 30);
    assert_eq!(loan(&env).fees_owed, Amount::from_ccd(60), "month 3");
    tick_days(&mut env, 200);
    assert_eq!(loan(&env).fees_owed, Amount::from_ccd(60), "capped at three");
}

#[test]
fn repayments_clear_fees_first_and_fees_reach_the_reserve() {
    let mut env = borrowed(400);
    tick_days(&mut env, 45); // month 1 late: owes 400 + 20
    update(&mut env, BORROWER, "repay", Amount::from_ccd(50), &()).expect("partial");
    let l = loan(&env);
    assert_eq!((l.fees_owed, l.outstanding), (Amount::zero(), Amount::from_ccd(370)));
    assert_eq!(
        reject(update(&mut env, BORROWER, "repay", Amount::from_ccd(371), &())),
        Error::OverRepayment
    );
    update(&mut env, BORROWER, "repay", Amount::from_ccd(370), &()).expect("catch up");
    assert_eq!(view::<_, Option<Loan>>(&env, "loanOf", &BORROWER), None);

    let pool: PoolView = view(&env, "view", &());
    assert_eq!(pool.fees_collected, Amount::from_ccd(20));
    assert_eq!(pool.total_outstanding, Amount::zero());

    let r = update(&mut env, LENDER, "withdrawFees", Amount::zero(), &Amount::from_ccd(20));
    assert_eq!(reject(r), Error::Unauthorized);
    let r = update(&mut env, ADMIN, "withdrawFees", Amount::zero(), &Amount::from_ccd(21));
    assert_eq!(reject(r), Error::InsufficientFees);
    update(&mut env, ADMIN, "withdrawFees", Amount::zero(), &Amount::from_ccd(20)).expect("fees out");
    // Lender still gets the full deposit back.
    update(&mut env, LENDER, "withdraw", Amount::zero(), &Amount::from_ccd(2_000)).expect("withdraw");
}

#[test]
fn default_only_after_three_late_months() {
    let mut env = borrowed(400);
    tick_days(&mut env, 30 + 89);
    let r = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER);
    assert_eq!(reject(r), Error::NotInDefault);
    tick_days(&mut env, 1); // day 90 after due
    let ok = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER).expect("anyone can mark");
    let events: Vec<Event> = ok
        .events()
        .flat_map(|(_, evs)| evs.iter().map(|e| e.parse().expect("event")))
        .collect();
    assert_eq!(events, vec![Event::Defaulted {
        borrower: BORROWER,
        nonce: 77,
        outstanding: Amount::from_ccd(400),
        fees_owed: Amount::from_ccd(60),
    }]);
    assert!(loan(&env).defaulted);
    let r = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER);
    assert_eq!(reject(r), Error::AlreadyDefaulted);
}

#[test]
fn catching_up_in_month_three_avoids_default() {
    let mut env = borrowed(100); // fee 5 CCD per month
    tick_days(&mut env, 30 + 75);
    update(&mut env, BORROWER, "repay", Amount::from_ccd(115), &()).expect("paid in full");
    tick_days(&mut env, 30);
    let r = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER);
    assert_eq!(reject(r), Error::NoLoan);
}

#[test]
fn defaulted_loan_can_still_be_repaid() {
    let mut env = borrowed(100);
    tick_days(&mut env, 30 + 90);
    update(&mut env, ADMIN, "markDefault", Amount::zero(), &BORROWER).expect("default");
    update(&mut env, BORROWER, "repay", Amount::from_ccd(115), &()).expect("collections recovered it");
    assert_eq!(view::<_, Option<Loan>>(&env, "loanOf", &BORROWER), None);
}
