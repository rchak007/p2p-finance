// Smoke test for the x402-paid credit check: <account-name> (a key in keys/) applies, the platform pays 5 CCD.
//   node scripts/x402-smoke.ts facilitator1 [base-url]
import { signMessage, buildBasicAccountSigner } from '@concordium/web-sdk';
import { loadAccount } from '../src/chain.ts';
const B = process.argv[3] ?? 'https://raspberrypi2.tailb9c5c8.ts.net';
const acc = loadAccount(process.argv[2] ?? 'facilitator1');
const post = (u: string, b: unknown) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const start = await (await post(`${B}/agency/apply/start`, { account: acc.address.address })).json();
const signature = await signMessage(acc.address, start.message, buildBasicAccountSigner(acc.privateKey));
const t = Date.now();
const r = await post(`${B}/verifier/credit-check`, { requestId: start.requestId, account: acc.address.address, signature });
console.log(r.status, `${((Date.now() - t) / 1000).toFixed(1)}s`, JSON.stringify(await r.json(), null, 1));
