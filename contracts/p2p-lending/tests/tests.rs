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
        // tier 1 (fair) = 50 CCD, tier 2 (good) = 100 CCD
        tier_limits: vec![Amount::from_ccd(50), Amount::from_ccd(100)],
        term: Duration::from_days(90),
        installment_period: Duration::from_hours(6), // 360 installments
        interest_bps: 500,                           // 5% flat
        default_after: Duration::from_days(1),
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

const LENDER2: AccountAddress = AccountAddress([4u8; 32]);

fn micro(m: u64) -> Amount { Amount::from_micro_ccd(m) }
fn tick_hours(env: &mut Env, h: u64) { env.chain.tick_block_time(Duration::from_hours(h)).unwrap(); }

fn borrowed(principal: u64) -> Env {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 2, 77), principal);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    env
}

fn status(env: &Env) -> LoanStatus {
    view::<_, Option<LoanStatus>>(env, "loanStatus", &BORROWER).expect("loan open")
}

fn position(env: &Env, who: AccountAddress) -> LenderPosition { view(env, "depositOf", &who) }

fn events(r: &ContractInvokeSuccess) -> Vec<Event> {
    r.events().flat_map(|(_, evs)| evs.iter().map(|e| e.parse().expect("event"))).collect()
}

#[test]
fn full_loan_cycle_with_interest() {
    let mut env = funded();
    assert_eq!(position(&env, LENDER).value, Amount::from_ccd(2_000));

    let p = borrow_params(&env, attestation(BORROWER, 2, 1), 100);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    assert_eq!(env.chain.contract_balance(env.pool), Some(Amount::from_ccd(1_900)));

    let s = status(&env);
    assert_eq!(s.loan.principal, Amount::from_ccd(100));
    assert_eq!(s.loan.total_due, Amount::from_ccd(105), "5% flat interest");
    assert_eq!(s.loan.installments, 360, "every 6 hours for 90 days");
    assert_eq!(s.next_installment, 1);
    assert_eq!(s.to_next_installment, micro(291_666), "105 / 360, rounded down");
    assert_eq!(s.arrears, Amount::zero());
    // Lent-out principal still counts for the lender.
    assert_eq!(position(&env, LENDER).value, Amount::from_ccd(2_000));

    update(&mut env, BORROWER, "repay", Amount::from_ccd(40), &()).expect("partial");
    update(&mut env, BORROWER, "repay", Amount::from_ccd(65), &()).expect("pays off");
    assert_eq!(view::<_, Option<LoanStatus>>(&env, "loanStatus", &BORROWER), None);

    let pool: PoolView = view(&env, "view", &());
    assert_eq!((pool.outstanding_principal, pool.open_loans), (Amount::zero(), 0));
    assert_eq!(pool.liquidity, Amount::from_ccd(2_005));
    assert_eq!(position(&env, LENDER).value, Amount::from_ccd(2_005), "interest went to the lender");

    update(&mut env, LENDER, "withdraw", Amount::zero(), &Amount::from_ccd(2_005)).expect("withdraw");
    assert_eq!(env.chain.contract_balance(env.pool), Some(Amount::zero()));
    assert_eq!(position(&env, LENDER).shares, 0);
}

#[test]
fn installments_fall_due_every_six_hours() {
    let mut env = borrowed(100);
    tick_hours(&mut env, 5);
    assert_eq!(status(&env).arrears, Amount::zero());
    tick_hours(&mut env, 1);
    let s = status(&env);
    assert_eq!((s.installments_passed, s.arrears), (1, micro(291_666)));
    tick_hours(&mut env, 6);
    assert_eq!(status(&env).arrears, micro(583_333), "two installments: 105 * 2 / 360");

    update(&mut env, BORROWER, "repay", micro(583_333), &()).expect("catch up");
    let s = status(&env);
    assert_eq!((s.arrears, s.next_installment), (Amount::zero(), 3));
    assert_eq!(s.to_next_installment, micro(875_000 - 583_333));

    // After the term everything is due.
    tick_hours(&mut env, 24 * 90);
    let s = status(&env);
    assert_eq!(s.installments_passed, 360);
    assert_eq!(s.arrears, Amount::from_ccd(105) - micro(583_333));
}

#[test]
fn paying_early_moves_the_schedule_forward() {
    let mut env = borrowed(100);
    update(&mut env, BORROWER, "repay", Amount::from_ccd(10), &()).expect("prepay");
    // 10 CCD covers 34 installments (9.9166) but not 35 (10.2083).
    let s = status(&env);
    assert_eq!(s.next_installment, 35);
    assert_eq!(s.to_next_installment, micro(10_208_333 - 10_000_000));
    tick_hours(&mut env, 6 * 34);
    assert_eq!(status(&env).arrears, Amount::zero());
    tick_hours(&mut env, 6);
    assert_eq!(status(&env).arrears, micro(208_333));
}

#[test]
fn interest_is_shared_by_lenders_present_when_it_was_paid() {
    let mut env = setup();
    update(&mut env, LENDER, "deposit", Amount::from_ccd(1_000), &()).expect("deposit");
    let p = borrow_params(&env, attestation(BORROWER, 2, 1), 100);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    update(&mut env, BORROWER, "repay", Amount::from_ccd(105), &()).expect("repay");
    assert_eq!(position(&env, LENDER).value, Amount::from_ccd(1_005));

    // A later lender buys in at the new share price and gets none of the past interest.
    env.chain.create_account(Account::new(LENDER2, Amount::from_ccd(INIT_CCD)));
    update(&mut env, LENDER2, "deposit", Amount::from_ccd(1_005), &()).expect("deposit 2");
    assert_eq!(position(&env, LENDER2).shares, position(&env, LENDER).shares);
    assert_eq!(position(&env, LENDER2).value, Amount::from_ccd(1_005));
    update(&mut env, LENDER, "withdraw", Amount::zero(), &Amount::from_ccd(1_005)).expect("w1");
    update(&mut env, LENDER2, "withdraw", Amount::zero(), &Amount::from_ccd(1_005)).expect("w2");
    let pool: PoolView = view(&env, "view", &());
    assert_eq!((pool.total_shares, pool.liquidity), (0, Amount::zero()));
}

#[test]
fn default_one_day_after_the_oldest_missed_installment() {
    let mut env = borrowed(100); // installment 1 due at 6h, default possible at 30h
    tick_hours(&mut env, 29);
    assert!(!status(&env).can_be_defaulted);
    let r = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER);
    assert_eq!(reject(r), Error::NotInDefault);

    tick_hours(&mut env, 1);
    assert!(status(&env).can_be_defaulted);
    let ok = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER).expect("anyone can mark");
    assert_eq!(events(&ok), vec![Event::Defaulted { borrower: BORROWER, nonce: 77, remaining: Amount::from_ccd(105) }]);
    assert!(status(&env).loan.defaulted);
    let r = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER);
    assert_eq!(reject(r), Error::AlreadyDefaulted);
}

#[test]
fn paying_the_arrears_avoids_default() {
    let mut env = borrowed(100);
    tick_hours(&mut env, 29); // installments 1..4 due
    let arrears = status(&env).arrears;
    assert_eq!(arrears, micro(1_166_666));
    update(&mut env, BORROWER, "repay", arrears, &()).expect("catch up");
    tick_hours(&mut env, 1);
    // Oldest unpaid is now installment 5 (due at 30h): default not before 54h.
    let r = update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER);
    assert_eq!(reject(r), Error::NotInDefault);
    tick_hours(&mut env, 24);
    update(&mut env, LENDER, "markDefault", Amount::zero(), &BORROWER).expect("missed again");
}

#[test]
fn defaulted_loan_can_still_be_repaid() {
    let mut env = borrowed(50);
    tick_hours(&mut env, 30);
    update(&mut env, ADMIN, "markDefault", Amount::zero(), &BORROWER).expect("default");
    update(&mut env, BORROWER, "repay", micro(52_500_000), &()).expect("collections recovered it");
    assert_eq!(view::<_, Option<Loan>>(&env, "loanOf", &BORROWER), None);
}

#[test]
fn init_rejects_a_schedule_that_does_not_divide_the_term() {
    let mut chain = Chain::new();
    chain.create_account(Account::new(ADMIN, Amount::from_ccd(INIT_CCD)));
    let module = module_load_v1("concordium-out/module.wasm.v1").expect("module built");
    let d = chain.module_deploy_v1(SIGNER, ADMIN, module).expect("deploys");
    let params = InitParams {
        verifier_key: PublicKeyEd25519([0u8; 32]),
        tier_limits: vec![Amount::from_ccd(50)],
        term: Duration::from_days(90),
        installment_period: Duration::from_hours(7),
        interest_bps: 500,
        default_after: Duration::from_days(1),
    };
    let r = chain.contract_init(SIGNER, ADMIN, Energy::from(10_000), InitContractPayload {
        amount: Amount::zero(),
        mod_ref: d.module_reference,
        init_name: OwnedContractName::new_unchecked("init_p2p-lending".into()),
        param: OwnedParameter::from_serial(&params).unwrap(),
    });
    assert!(r.is_err());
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
    let att = attestation(BORROWER, 2, 1);
    let forged = sign(&env, &SigningKey::from_bytes(&[9u8; 32]), &att);
    let p = BorrowParams { attestation: att, signature: forged, amount: Amount::from_ccd(10) };
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::InvalidSignature);
}

#[test]
fn rejects_tampered_tier() {
    let mut env = funded();
    let mut p = borrow_params(&env, attestation(BORROWER, 1, 1), 50);
    p.attestation.tier = 2; // signature was over tier 1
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
    update(&mut env, BORROWER, "repay", micro(52_500_000), &()).expect("repay");
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::NonceUsed);
}

#[test]
fn enforces_tier_limits() {
    let mut env = funded();
    let p = borrow_params(&env, attestation(BORROWER, 1, 1), 51);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::AmountOverLimit);
    let p = borrow_params(&env, attestation(BORROWER, 2, 2), 101);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::AmountOverLimit);
    let p = borrow_params(&env, attestation(BORROWER, 0, 3), 1);
    assert_eq!(reject(update(&mut env, BORROWER, "borrow", Amount::zero(), &p)), Error::TierNotEligible);
    let p = borrow_params(&env, attestation(BORROWER, 3, 4), 1);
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
    let mut env = setup();
    update(&mut env, LENDER, "deposit", Amount::from_ccd(150), &()).expect("deposit");
    let p = borrow_params(&env, attestation(BORROWER, 2, 1), 100);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    let r = update(&mut env, LENDER, "withdraw", Amount::zero(), &Amount::from_ccd(51));
    assert_eq!(reject(r), Error::InsufficientLiquidity);
    update(&mut env, LENDER, "withdraw", Amount::zero(), &Amount::from_ccd(50)).expect("free part");
    let r = update(&mut env, BORROWER, "withdraw", Amount::zero(), &Amount::from_ccd(1));
    assert_eq!(reject(r), Error::InsufficientLiquidity, "nothing left to withdraw");
}

#[test]
fn non_lender_cannot_withdraw() {
    let mut env = funded();
    let r = update(&mut env, BORROWER, "withdraw", Amount::zero(), &Amount::from_ccd(1));
    assert_eq!(reject(r), Error::InsufficientShares);
}

#[test]
fn cannot_overpay_or_repay_without_loan() {
    let mut env = funded();
    assert_eq!(reject(update(&mut env, BORROWER, "repay", Amount::from_ccd(1), &())), Error::NoLoan);
    let p = borrow_params(&env, attestation(BORROWER, 1, 1), 50);
    update(&mut env, BORROWER, "borrow", Amount::zero(), &p).expect("borrow");
    let r = update(&mut env, BORROWER, "repay", micro(52_500_001), &());
    assert_eq!(reject(r), Error::OverRepayment);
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
