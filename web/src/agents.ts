// "Who you're dealing with": checks our two services' Concordium Agent Registry
// (CIS-8004) badges in the browser before the site sends them anything.
//
// For each agent:
//  1. Concordium's badge check: on-chain agent Active, Agent Card fetched, its
//     SHA-256 matches the on-chain anchor, badge well formed.
//  2. Our own re-check of the card: fetch it here, hash it here, compare.
//  3. The owner is the account we expect (pinned below), so a transferred or
//     re-registered NFT fails.
//  4. The owner account has a verified Concordium ID: read from the chain, with
//     the identity provider that verified it.
import { AccountAddress, ConcordiumGRPCWebClient } from '@concordium/web-sdk';

export type AgentRole = 'agency' | 'verifier';

type AgentRef = { role: AgentRole; title: string; does: string; badge: string; tokenId: number; owner: string };

export const AGENTS: AgentRef[] = [
    {
        role: 'agency',
        title: 'P2P Credit Agency',
        does: 'Checks your credit and issues your tier credential',
        badge: 'JyP9Y289L4iAjXLjRALLU',
        tokenId: 1755,
        owner: '42q3JgovhWPA5QNbgxEAzwwQz3uajQaXP5WqgqXKmuyWvhnLBg',
    },
    {
        role: 'verifier',
        title: 'P2P Finance Pool Verifier',
        does: 'Checks proofs, approves loans for the pool, marks defaults',
        badge: 'JyP9Y3DdG6D6ZeaatWkc6',
        tokenId: 1756,
        owner: '4762fPMtqNVCikFzgXsWNERkSQYXWqi9FvbwGnoLg2hJH6qorG',
    },
];

export const REGISTRY = '12802,0';
const BADGE_API = 'https://agent-registry-mcp.concordium.com/v1/check-badge';
export const badgeCheckUrl = (badge: string) => `${BADGE_API}/${badge}?network=testnet`;

export type AgentCheck = {
    ref: AgentRef;
    ok: boolean;
    cardUrl?: string;
    identityProvider?: string;
    checks: { label: string; ok: boolean }[];
    error?: string;
};

type BadgeVerdict = {
    badge_valid: boolean;
    agent_uri?: string;
    on_chain?: { owner_account: string; status: string; metadata_hash_hex: string };
    checks?: Record<string, boolean>;
};

const grpc = new ConcordiumGRPCWebClient('https://grpc.testnet.concordium.com', 20000);
let providers: Promise<Map<number, string>> | null = null;

async function providerNames(): Promise<Map<number, string>> {
    providers ??= (async () => {
        const m = new Map<number, string>();
        for await (const ip of grpc.getIdentityProviders()) m.set(ip.ipIdentity, ip.ipDescription.name);
        return m;
    })();
    return providers;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
    const d = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function checkOne(ref: AgentRef): Promise<AgentCheck> {
    const checks: AgentCheck['checks'] = [];
    try {
        const res = await fetch(badgeCheckUrl(ref.badge));
        if (!res.ok) throw new Error(`badge check returned ${res.status}`);
        const v = (await res.json()) as BadgeVerdict;
        checks.push({ label: `Registered agent #${ref.tokenId}, Active on the Agent Registry`, ok: v.on_chain?.status === 'Active' });
        checks.push({ label: 'Concordium badge check passes', ok: v.badge_valid === true });

        let cardOk = false;
        if (v.agent_uri && v.on_chain) {
            const card = await fetch(v.agent_uri, { cache: 'no-store' }).then((r) => r.arrayBuffer());
            cardOk = (await sha256Hex(card)) === v.on_chain.metadata_hash_hex;
        }
        checks.push({ label: 'Agent Card matches its on-chain fingerprint (checked in your browser)', ok: cardOk });

        const ownerOk = v.on_chain?.owner_account === ref.owner;
        checks.push({ label: 'Owned by the expected account', ok: ownerOk });

        let identityProvider: string | undefined;
        try {
            const info = await grpc.getAccountInfo(AccountAddress.fromBase58(ref.owner));
            const cred = Object.values(info.accountCredentials)[0]?.value.contents as { ipIdentity?: number } | undefined;
            if (cred && typeof cred.ipIdentity === 'number') {
                identityProvider = (await providerNames()).get(cred.ipIdentity) ?? `identity provider ${cred.ipIdentity}`;
            }
        } catch {
            /* reported as a failed check below */
        }
        checks.push({ label: identityProvider ? `Owner identity verified by ${identityProvider}` : 'Owner has a verified Concordium ID', ok: !!identityProvider });

        return { ref, ok: checks.every((c) => c.ok), cardUrl: v.agent_uri, identityProvider, checks };
    } catch (e) {
        return { ref, ok: false, checks, error: (e as Error).message };
    }
}

let cached: Promise<AgentCheck[]> | null = null;

/** Checks both agents once per page load. */
export function checkAgents(fresh = false): Promise<AgentCheck[]> {
    if (fresh || !cached) cached = Promise.all(AGENTS.map(checkOne));
    return cached;
}

/** Refuses to continue unless the agent's badge verified. */
export async function requireAgent(role: AgentRole): Promise<void> {
    const c = (await checkAgents()).find((a) => a.ref.role === role)!;
    if (!c.ok) {
        throw new Error(
            `${c.ref.title} did not pass its Agent Registry check, so this site won't send it anything. See "Who you're dealing with" above.`,
        );
    }
}
