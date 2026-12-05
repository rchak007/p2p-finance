// Registers our services as CIS-8004 agents on Concordium's Agent Registry.
//
// The hosted registry MCP server builds unsigned payloads; this signs and submits
// them from the owner account in keys/ (nothing secret leaves the Pi).
//
//   node scripts/agent.ts register <account-name>              mint an agent NFT to the account
//   node scripts/agent.ts set-uri  <account-name> <token> <uri> <sha256>   pin the Agent Card
//   node scripts/agent.ts mcp <tool> '<json args>'              call any registry tool (reads)
import {
    AccountTransactionType,
    CcdAmount,
    ContractAddress,
    Energy,
    Parameter,
    ReceiveName,
} from '@concordium/web-sdk';
import { checkAccountKey, loadAccount, send, testnetClient } from '../src/chain.ts';

const MCP = 'https://agent-registry-mcp.concordium.com/mcp';

export async function mcp(tool: string, args: Record<string, unknown>): Promise<unknown> {
    const res = await fetch(MCP, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }),
    });
    const d = (await res.json()) as { result?: { content?: { text: string }[]; isError?: boolean }; error?: unknown };
    if (d.error) throw new Error(`${tool}: ${JSON.stringify(d.error)}`);
    const text = d.result?.content?.map((c) => c.text).join('') ?? '';
    if (d.result?.isError) throw new Error(`${tool}: ${text}`);
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

type Built = {
    contract_address: { index: number; subindex: number };
    receive_name: string;
    parameter_hex: string;
    suggested_energy: number;
    sender: string;
};

async function submit(accountName: string, built: Built) {
    const client = testnetClient();
    const acc = loadAccount(accountName);
    await checkAccountKey(client, acc);
    if (built.sender && built.sender !== acc.address.address) throw new Error('payload built for a different sender');
    if (built.contract_address.index !== 12802 || built.contract_address.subindex !== 0) {
        throw new Error(`refusing: payload targets ${built.contract_address.index},${built.contract_address.subindex}, not the testnet registry`);
    }
    const outcome = await send(client, acc, AccountTransactionType.Update, {
        amount: CcdAmount.zero(),
        address: ContractAddress.create(built.contract_address.index, built.contract_address.subindex),
        receiveName: ReceiveName.fromString(built.receive_name),
        message: Parameter.fromHexString(built.parameter_hex),
        maxContractExecutionEnergy: Energy.create(Math.ceil(built.suggested_energy * 1.5)),
    });
    const s = outcome.summary as { transactionType?: string; rejectReason?: unknown; events?: unknown };
    if (s.transactionType === 'failed') throw new Error(`rejected: ${JSON.stringify(s.rejectReason)}`);
    return { txHash: (s as { hash?: string }).hash, block: outcome.blockHash, summary: s };
}

const bigintSafe = (_k: string, v: unknown) => (typeof v === 'bigint' ? v.toString() : v);

async function main() {
    const [cmd, ...a] = process.argv.slice(2);
    if (cmd === 'mcp') {
        console.log(JSON.stringify(await mcp(a[0], JSON.parse(a[1] ?? '{}')), null, 2));
    } else if (cmd === 'register') {
        const acc = loadAccount(a[0]);
        const built = (await mcp('build_register', { network: 'testnet', sender: acc.address.address })) as Built;
        const r = await submit(a[0], built);
        console.log(JSON.stringify(r, bigintSafe, 2));
    } else if (cmd === 'set-uri') {
        const [name, token, uri, hash] = a;
        const acc = loadAccount(name);
        const built = (await mcp('build_set_agent_uri', {
            network: 'testnet',
            sender: acc.address.address,
            token_id: token,
            agent_uri: uri,
            metadata_hash_hex: hash,
        })) as Built;
        const r = await submit(name, built);
        console.log(JSON.stringify({ txHash: r.txHash, block: r.block }, bigintSafe, 2));
    } else {
        console.error('usage: register <acct> | set-uri <acct> <token> <uri> <sha256> | mcp <tool> <json>');
        process.exit(2);
    }
}

main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
});
