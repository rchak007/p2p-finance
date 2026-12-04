// Manage the mock bureau's credit files (data/bureau.json, git-ignored).
//   node scripts/bureau.ts set <account> <score> <label>
//   node scripts/bureau.ts show
// Scores: 700+ good (tier 2, 100 CCD), 620-699 fair (tier 1, 50 CCD), below 620 poor (no loan).
import { join } from 'node:path';
import { Bureau, decide } from '../src/bureau.ts';
import { JsonStore } from '../src/store.ts';

const dataDir = process.env.DATA_DIR ?? './data';
const file = join(dataDir, 'bureau.json');
const [cmd, account, score, ...label] = process.argv.slice(2);
if (cmd === 'set' && account && score) {
    const b = new Bureau(file);
    const prev = b.get(account);
    b.set(account, { label: label.join(' ') || prev?.label || 'unnamed', score: Number(score), defaults: prev?.defaults ?? [] });
    console.log(account, '→', decide(b.get(account)));
} else if (cmd === 'show') {
    const all = new JsonStore<Record<string, unknown>>(file, {}).read() as Record<string, Parameters<typeof decide>[0]>;
    for (const [a, f] of Object.entries(all)) console.log(a, f!.label, f!.score, `defaults=${f!.defaults.length}`, decide(f).band);
} else {
    console.log('usage: node scripts/bureau.ts set <account> <score> <label> | show');
    process.exit(1);
}
