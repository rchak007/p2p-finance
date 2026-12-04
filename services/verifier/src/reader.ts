// Read-only views of the pool, decoded with the module's embedded schema, so the
// website needs no gRPC or wasm of its own. Also serves the schema the wallet
// needs to serialize `borrow` parameters.
import {
    AccountAddress,
    ContractAddress,
    ContractName,
    EntrypointName,
    Parameter,
    ReceiveName,
    deserializeReceiveReturnValue,
    getEmbeddedModuleSchema,
    type ConcordiumGRPCClient,
} from '@concordium/web-sdk';
import type { ContractRef } from './message.ts';

export interface PoolReader {
    schemaBase64(): string;
    pool(): Promise<unknown>;
    loanStatus(account: string): Promise<unknown>;
    position(account: string): Promise<unknown>;
}

const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));

export class GrpcPoolReader implements PoolReader {
    readonly #client: ConcordiumGRPCClient;
    readonly #pool: ContractAddress.Type;
    #schema!: Uint8Array;

    private constructor(client: ConcordiumGRPCClient, pool: ContractRef) {
        this.#client = client;
        this.#pool = ContractAddress.create(pool.index, pool.subindex);
    }

    static async create(client: ConcordiumGRPCClient, pool: ContractRef): Promise<GrpcPoolReader> {
        const r = new GrpcPoolReader(client, pool);
        const info = await client.getInstanceInfo(r.#pool);
        const schema = await getEmbeddedModuleSchema(await client.getModuleSource(info.sourceModule));
        if (!schema) throw new Error('pool module has no embedded schema');
        r.#schema = new Uint8Array(schema.buffer);
        return r;
    }

    schemaBase64(): string {
        return Buffer.from(this.#schema).toString('base64');
    }

    async #view(entry: string, param?: Uint8Array): Promise<unknown> {
        const r = await this.#client.invokeContract({
            contract: this.#pool,
            method: ReceiveName.fromString(`p2p-lending.${entry}`),
            parameter: param ? Parameter.fromBuffer(Uint8Array.from(param).buffer) : undefined,
        });
        if (r.tag !== 'success' || !r.returnValue) throw new Error(`${entry} failed`);
        return plain(
            deserializeReceiveReturnValue(
                Uint8Array.from(r.returnValue.buffer).buffer,
                Uint8Array.from(this.#schema).buffer,
                ContractName.fromString('p2p-lending'),
                EntrypointName.fromString(entry),
            ),
        );
    }

    pool() {
        return this.#view('view');
    }

    loanStatus(account: string) {
        return this.#view('loanStatus', AccountAddress.fromBase58(account).decodedAddress);
    }

    position(account: string) {
        return this.#view('depositOf', AccountAddress.fromBase58(account).decodedAddress);
    }
}
