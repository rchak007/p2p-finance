export const CONFIG = {
    network: 'testnet' as const,
    pool: { index: 13259n, subindex: 0n },
    registry: { index: 13227n, subindex: 0n },
    credentialType: 'P2PFinanceTierCredential',
    credentialSchemaUrl: 'https://raw.githubusercontent.com/rchak007/p2p-finance/main/credentials/tier-credential-schema.json',
    credentialMetadataUrl: 'https://raw.githubusercontent.com/rchak007/p2p-finance/main/credentials/tier-credential-metadata.json',
    verifierUrl: (import.meta.env.VITE_VERIFIER_URL as string | undefined) ?? 'http://localhost:8787',
    agencyUrl: (import.meta.env.VITE_AGENCY_URL as string | undefined) ?? 'http://localhost:8788',
    explorer: 'https://testnet.ccdscan.io',
};

/** Contract error codes, in the order of `enum Error` in contracts/p2p-lending/src/lib.rs (code = -(index + 1)). */
export const CONTRACT_ERRORS = [
    'ParseParams',
    'Unauthorized',
    'OnlyAccount',
    'InvalidSignature',
    'AttestationExpired',
    'WrongBorrower',
    'NonceUsed',
    'TierNotEligible',
    'AmountOverLimit',
    'ZeroAmount',
    'LoanAlreadyOpen',
    'InsufficientLiquidity',
    'NoLoan',
    'OverRepayment',
    'InsufficientShares',
    'NoTierLimits',
    'BadSchedule',
    'NotInDefault',
    'AlreadyDefaulted',
    'TransferFailed',
    'LogFull',
    'LogMalformed',
];

export const ERROR_TEXT: Record<string, string> = {
    InsufficientLiquidity: 'The pool does not hold enough CCD for that right now.',
    AmountOverLimit: 'That is more than your credit tier allows.',
    LoanAlreadyOpen: 'You already have a loan open. Pay it off first.',
    AttestationExpired: 'The approval expired before the transaction landed. Try again.',
    OverRepayment: 'That is more than you owe.',
    InsufficientShares: 'That is more than your deposit is worth.',
    NotInDefault: 'This loan is not in default.',
    AlreadyDefaulted: 'This loan is already marked defaulted.',
    NoLoan: 'There is no open loan for this account.',
};
