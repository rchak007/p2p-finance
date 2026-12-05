import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { HttpError, apply, handleDefault, issue, startApplication, type Agency } from './agency.ts';
import { CREDIT_CHECK_PRICE_MICRO, type Paywall } from './paywall.ts';

const MAX_BODY = 256 * 1024;

async function readRaw(req: IncomingMessage): Promise<Buffer> {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) throw new HttpError(413, 'too_large', 'request body too large');
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

function json(raw: Buffer): Record<string, unknown> {
    try {
        const v = JSON.parse(raw.toString('utf8') || '{}');
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
        return v;
    } catch {
        throw new HttpError(400, 'bad_json', 'body must be a JSON object');
    }
}

export type PublicInfo = {
    registry: { index: number; subindex: number };
    issuerAccount: string;
    credentialType: string;
    credentialSchemaUrl: string;
    credentialMetadataUrl: string;
    tiers: { tier: number; band: string }[];
};

export function makeServer(a: Agency, info: PublicInfo, corsOrigin: string, agentCardFile?: string, paywall?: Paywall): Server {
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
            if (req.method === 'GET' && path === '/info') return send(200, { service: 'p2p-credit-agency', ...info });
            if (req.method === 'GET' && path === '/agent-card.json' && agentCardFile) {
                // Served byte for byte: the registry pins the SHA-256 of exactly these bytes.
                const body = await readFile(agentCardFile);
                res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-cache' });
                return res.end(body);
            }
            if (req.method === 'POST' && path === '/apply/start') return send(200, startApplication(a, json(await readRaw(req))));
            if (req.method === 'POST' && path === '/apply') {
                const body = json(await readRaw(req));
                if (!paywall) return send(200, await apply(a, body));
                // x402: 402 until a verified 5 CCD payment comes with the request. The check runs
                // first and the payment settles only if it succeeded, so nobody pays for an error.
                const charge = await paywall.check(req.headers['payment-signature'] as string | undefined);
                if (!charge.paid) {
                    res.writeHead(402, {
                        'content-type': 'application/json',
                        'access-control-allow-origin': corsOrigin,
                        ...charge.headers,
                    });
                    return res.end(JSON.stringify(charge.body));
                }
                const decision = await apply(a, body);
                const s = await paywall.settle(charge);
                if (!s.ok) {
                    if ('issueToken' in decision) a.tokens.delete(decision.issueToken);
                    throw new HttpError(402, 'payment_failed', `payment did not settle: ${s.error ?? 'unknown'}`);
                }
                console.log(`credit check paid: ${s.transaction} from ${s.payer}`);
                res.setHeader('payment-response', s.header);
                return send(200, {
                    ...decision,
                    payment: { protocol: 'x402', amountMicroCcd: CREDIT_CHECK_PRICE_MICRO, transaction: s.transaction, payer: s.payer, payTo: info.issuerAccount },
                });
            }
            if (req.method === 'POST' && path === '/issue') return send(200, await issue(a, json(await readRaw(req))));
            if (req.method === 'POST' && path === '/reports/default') {
                return send(200, await handleDefault(a, await readRaw(req), req.headers));
            }
            send(404, { error: 'not_found' });
        } catch (e) {
            if (e instanceof HttpError) return send(e.status, { error: e.code, message: e.message });
            console.error(e);
            send(500, { error: 'internal' });
        }
    });
}
