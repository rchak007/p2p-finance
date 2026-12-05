import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { HttpError, attest, issueChallenge, issueLenderChallenge, verifyLender, type Verifier } from './attest.ts';
import type { CreditCheckBuyer } from './creditcheck.ts';
import type { PoolReader } from './reader.ts';

const ACCOUNT_PATH = /^\/(loan|position)\/([1-9A-HJ-NP-Za-km-z]{50})$/;

const MAX_BODY = 512 * 1024;

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) throw new HttpError(413, 'too_large', 'request body too large');
        chunks.push(chunk);
    }
    try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
        return v;
    } catch {
        throw new HttpError(400, 'bad_json', 'body must be a JSON object');
    }
}

export function info(v: Verifier) {
    return {
        service: 'p2p-finance-verifier',
        verifierPublicKey: v.signer.publicKeyHex,
        pool: { index: Number(v.pool.index), subindex: Number(v.pool.subindex) },
        tierRegistry: { index: Number(v.policy.registry.index), subindex: Number(v.policy.registry.subindex) },
        identityProviders: v.policy.identityProviders,
        maxTier: v.policy.maxTier,
        minAge: v.policy.minAge,
        attestationTtlSeconds: v.attestationTtlMs / 1000,
    };
}

export function makeServer(v: Verifier, corsOrigin: string, reader?: PoolReader, agentCardFile?: string, buyer?: CreditCheckBuyer): Server {
    return createServer(async (req: IncomingMessage, res: ServerResponse) => {
        const send = (status: number, body: unknown) => {
            res.writeHead(status, {
                'content-type': 'application/json',
                'access-control-allow-origin': corsOrigin,
                'access-control-allow-headers': 'content-type',
                'access-control-allow-methods': 'GET, POST, OPTIONS',
            });
            res.end(JSON.stringify(body));
        };
        try {
            const path = new URL(req.url ?? '/', 'http://x').pathname;
            if (req.method === 'OPTIONS') return send(204, null);
            if (req.method === 'GET' && path === '/health') return send(200, { ok: true });
            if (req.method === 'GET' && path === '/info') return send(200, info(v));
            if (req.method === 'GET' && path === '/agent-card.json' && agentCardFile) {
                // Served byte for byte: the registry pins the SHA-256 of exactly these bytes.
                const body = await readFile(agentCardFile);
                res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-cache' });
                return res.end(body);
            }
            if (reader && req.method === 'GET') {
                if (path === '/schema') return send(200, { schema: reader.schemaBase64() });
                if (path === '/pool') return send(200, await reader.pool());
                const m = ACCOUNT_PATH.exec(path);
                if (m) return send(200, m[1] === 'loan' ? await reader.loanStatus(m[2]) : await reader.position(m[2]));
            }
            if (req.method === 'POST' && path === '/challenge') {
                const body = await readJson(req);
                return send(200, issueChallenge(v, body.tier));
            }
            if (req.method === 'POST' && path === '/credit-check' && buyer) {
                // The platform pays the agency for this check over x402; the borrower pays nothing.
                return send(200, await buyer.check(await readJson(req)));
            }
            if (req.method === 'POST' && path === '/lender/challenge') return send(200, issueLenderChallenge(v));
            if (req.method === 'POST' && path === '/lender/verify') {
                const body = await readJson(req);
                return send(200, await verifyLender(v, body));
            }
            if (req.method === 'POST' && path === '/attest') {
                const body = await readJson(req);
                return send(200, await attest(v, body));
            }
            send(404, { error: 'not_found' });
        } catch (e) {
            if (e instanceof HttpError) return send(e.status, { error: e.code, message: e.message });
            console.error(e);
            send(500, { error: 'internal' });
        }
    });
}
