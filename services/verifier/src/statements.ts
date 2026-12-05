import { ContractAddress, Web3StatementBuilder, type CredentialStatements } from '@concordium/web-sdk';
import type { ContractRef } from './message.ts';

export type StatementPolicy = {
    registry: ContractRef;
    identityProviders: number[];
    tierAttribute: string;
    maxTier: number;
    minAge: number;
};

/**
 * What the borrower's wallet must prove, in one presentation:
 * - tier credential from our registry, not revoked, tier >= `tier`
 * - Concordium ID from an accepted identity provider, age >= minAge
 * Nothing is revealed: both are range proofs.
 */
export function borrowerStatements(policy: StatementPolicy, tier: number): CredentialStatements {
    if (!Number.isInteger(tier) || tier < 1 || tier > policy.maxTier) throw new Error(`tier must be 1..${policy.maxTier}`);
    return new Web3StatementBuilder()
        .addForVerifiableCredentials([ContractAddress.create(policy.registry.index, policy.registry.subindex)], (b) =>
            // Range upper bound is exclusive.
            b.addRange(policy.tierAttribute, BigInt(tier), BigInt(policy.maxTier + 1)),
        )
        .addForIdentityCredentials(policy.identityProviders, (b) => b.addMinimumAge(policy.minAge))
        .getStatements();
}

/** What a lender's wallet must prove: a Concordium ID from an accepted identity provider, age >= minAge. Nothing revealed. */
export function lenderStatements(policy: StatementPolicy): CredentialStatements {
    return new Web3StatementBuilder()
        .addForIdentityCredentials(policy.identityProviders, (b) => b.addMinimumAge(policy.minAge))
        .getStatements();
}

/** Order-independent, type-tolerant form for comparing statements. */
export function canonical(value: unknown): unknown {
    if (typeof value === 'bigint' || typeof value === 'number') return String(value);
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(value).sort()) out[k] = canonical((value as Record<string, unknown>)[k]);
        return out;
    }
    return value;
}

export function sameStatements(a: unknown, b: unknown): boolean {
    return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

/** JSON for HTTP: bigints become numbers (all values here are small), contract addresses plain. */
export function statementsToJSON(statements: CredentialStatements): unknown {
    return JSON.parse(
        JSON.stringify(statements, (_k, v) => {
            if (typeof v === 'bigint') return Number(v);
            if (v && typeof v === 'object' && v.__type === 'ccd_contract_address') {
                return { index: Number(v.index), subindex: Number(v.subindex) };
            }
            return v;
        }),
    );
}
