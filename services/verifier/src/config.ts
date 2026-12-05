import type { Network } from '@concordium/web-sdk';
import type { ContractRef } from './message.ts';

export type Config = {
    network: Network;
    grpcHost: string;
    grpcPort: number;
    port: number;
    pool: ContractRef;
    registry: ContractRef;
    tierAttribute: string;
    maxTier: number;
    minAge: number;
    identityProviders: number[];
    keyFile: string;
    dataDir: string;
    challengeTtlMs: number;
    attestationTtlMs: number;
    watchIntervalMs: number;
    agencyReportUrl: string | null;
    /** x402 credit checks: agency base URL, paying account, expected payee. Off when agencyUrl is null. */
    agencyUrl: string | null;
    creditCheckPayer: string;
    agencyPayTo: string;
    creditCheckMaxMicro: string;
    keeperAccount: string | null;
    defaultAfterMs: number;
    corsOrigin: string;
};

function contract(name: string, value: string | undefined): ContractRef {
    const m = /^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(value ?? '');
    if (!m) throw new Error(`${name} must be "index,subindex"`);
    return { index: BigInt(m[1]), subindex: BigInt(m[2]) };
}

function int(name: string, value: string | undefined, fallback: number): number {
    if (value === undefined || value === '') return fallback;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer`);
    return n;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
    const network = (env.NETWORK ?? 'Testnet') as Network;
    if (network !== 'Testnet' && network !== 'Mainnet') throw new Error('NETWORK must be Testnet or Mainnet');
    const identityProviders = (env.IDENTITY_PROVIDERS ?? '').split(',').filter((s) => s.trim() !== '').map((s) => int('IDENTITY_PROVIDERS', s.trim(), 0));
    if (identityProviders.length === 0) throw new Error('IDENTITY_PROVIDERS must list at least one index');
    return {
        network,
        grpcHost: env.GRPC_HOST ?? 'grpc.testnet.concordium.com',
        grpcPort: int('GRPC_PORT', env.GRPC_PORT, 20000),
        port: int('PORT', env.PORT, 8787),
        pool: contract('POOL_CONTRACT', env.POOL_CONTRACT),
        registry: contract('TIER_REGISTRY', env.TIER_REGISTRY),
        tierAttribute: env.TIER_ATTRIBUTE || 'tier',
        maxTier: int('MAX_TIER', env.MAX_TIER, 3),
        minAge: int('MIN_AGE', env.MIN_AGE, 18),
        identityProviders,
        keyFile: env.VERIFIER_KEY_FILE ?? './verifier.key',
        dataDir: env.DATA_DIR ?? './data',
        challengeTtlMs: int('CHALLENGE_TTL_SECONDS', env.CHALLENGE_TTL_SECONDS, 300) * 1000,
        attestationTtlMs: int('ATTESTATION_TTL_SECONDS', env.ATTESTATION_TTL_SECONDS, 300) * 1000,
        watchIntervalMs: int('WATCH_INTERVAL_SECONDS', env.WATCH_INTERVAL_SECONDS, 60) * 1000,
        agencyReportUrl: env.AGENCY_REPORT_URL || null,
        agencyUrl: env.AGENCY_URL || null,
        creditCheckPayer: env.CREDIT_CHECK_PAYER ?? 'operator1',
        agencyPayTo: env.AGENCY_PAYTO ?? '42q3JgovhWPA5QNbgxEAzwwQz3uajQaXP5WqgqXKmuyWvhnLBg',
        creditCheckMaxMicro: env.CREDIT_CHECK_MAX_MICRO ?? '5000000',
        keeperAccount: env.KEEPER_ACCOUNT || null,
        defaultAfterMs: int('DEFAULT_AFTER_SECONDS', env.DEFAULT_AFTER_SECONDS, 86_400) * 1000,
        corsOrigin: env.CORS_ORIGIN ?? '*',
    };
}
