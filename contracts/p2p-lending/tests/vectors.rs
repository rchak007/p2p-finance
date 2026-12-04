//! Fixed byte vectors shared with the TypeScript verifier service
//! (`services/verifier/test/vectors.test.ts`). If one of these changes, the
//! verifier must change with it.
use concordium_std::*;
use ed25519_dalek::SigningKey;
use p2p_lending::*;

fn hex(bytes: &[u8]) -> String { bytes.iter().map(|b| format!("{b:02x}")).collect() }

pub const BORROW_MESSAGE_HEX: &str =
    "50325046696e616e63652f626f72726f772f7631e11000000000000000000000000000000303030303030303030303030303030303030303030303030303030303030303020068e5cf8b0100000807060504030201";
pub const LOAN_HEX: &str =
    "0100e1f50500000000402c420600000000a5e6080000000000020068e5cf8b010000009749010000000068010000080706050403020101";
pub const VERIFIER_PUBKEY_HEX: &str =
    "ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c";

fn vectors() -> (String, String, String) {
    let contract = ContractAddress::new(4321, 0);
    let att = Attestation {
        borrower: AccountAddress([3u8; 32]),
        tier: 2,
        expiry: Timestamp::from_timestamp_millis(1_700_000_000_000),
        nonce: 0x0102_0304_0506_0708,
    };
    let loan = Some(Loan {
        principal: Amount::from_ccd(100),
        total_due: Amount::from_ccd(105),
        repaid: Amount::from_micro_ccd(583_333),
        tier: 2,
        start: Timestamp::from_timestamp_millis(1_700_000_000_000),
        installment_period: Duration::from_hours(6),
        installments: 360,
        nonce: 0x0102_0304_0506_0708,
        defaulted: true,
    });
    let pk = SigningKey::from_bytes(&[7u8; 32]).verifying_key().to_bytes();
    (hex(&borrow_message(contract, &att)), hex(&to_bytes(&loan)), hex(&pk))
}

#[test]
fn shared_vectors_are_stable() {
    let (msg, loan, pk) = vectors();
    println!("BORROW_MESSAGE_HEX={msg}\nLOAN_HEX={loan}\nVERIFIER_PUBKEY_HEX={pk}");
    assert_eq!(msg, BORROW_MESSAGE_HEX);
    assert_eq!(loan, LOAN_HEX);
    assert_eq!(pk, VERIFIER_PUBKEY_HEX);
}
