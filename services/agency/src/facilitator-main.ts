// x402 facilitator for Concordium testnet, run by its own account (keys/facilitator1.*).
//
// A separate process and a separate account from both the payer (the platform's
// verifier, Operator1) and the payee (the credit agency, Agency1): the Concordium
// x402 scheme requires the sponsor to be neither. It checks each partially signed
// payment against the 9 rules of @x402/concordium, adds its sponsor signature (it
// pays the network fee), submits, and waits for finalization.
//
// Standard x402 facilitator HTTP API: GET /supported, POST /verify, POST /settle.
// Listens on localhost only; the agency is its only client.
import { createServer, type IncomingMessage } from 'node:http';
import { CONCORDIUM_TESTNET_CAIP2, toConcordiumFacilitatorSigner } from '@x402/concordium';
import { ExactConcordiumScheme } from '@x402/concordium/exact/facilitator';
import { x402Facilitator } from '@x402/core/facilitator';
import { checkAccountKey, loadAccount, testnetClient } from './chain.ts';

const env = process.env;
const account = loadAccount(env.FACILITATOR_ACCOUNT ?? 'facilitator1');
await checkAccountKey(testnetClient(), account);

const signer = toConcordiumFacilitatorSigner(account.address.address, account.privateKey, {
    host: 'grpc.testnet.concordium.com',
    port: 20000,
    useTls: true,
});
const facilitator = new x402Facilitator().register(CONCORDIUM_TESTNET_CAIP2, new ExactConcordiumScheme({ signer }));

async function body(req: IncomingMessage): Promise<{ paymentPayload: never; paymentRequirements: never }> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
        size += c.length;
        if (size > 256 * 1024) throw new Error('body too large');
        chunks.push(c);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const port = Number(env.FACILITATOR_PORT ?? 8791);
createServer(async (req, res) => {
    const send = (status: number, v: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));
    };
    try {
        const path = new URL(req.url ?? '/', 'http://x').pathname;
        if (req.method === 'GET' && path === '/supported') return send(200, facilitator.getSupported());
        if (req.method === 'POST' && (path === '/verify' || path === '/settle')) {
            const b = await body(req);
            const out =
                path === '/verify'
                    ? await facilitator.verify(b.paymentPayload, b.paymentRequirements)
                    : await facilitator.settle(b.paymentPayload, b.paymentRequirements);
            console.log(new Date().toISOString(), path, JSON.stringify(out));
            return send(200, out);
        }
        send(404, { error: 'not_found' });
    } catch (e) {
        console.error(e);
        send(500, { error: (e as Error).message });
    }
}).listen(port, '127.0.0.1', () => console.log(`x402 facilitator ${account.address.address} on 127.0.0.1:${port}`));
