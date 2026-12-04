// Calls the pool's `markDefault` for loans the verifier is watching once they are
// in default. Anyone may call it; the verifier does so with the operator account
// so a default is never left unmarked. Needs keys/<KEEPER_ACCOUNT>.key.
import { AccountAddress, AccountTransactionType, CcdAmount, ContractAddress, Energy, Parameter, ReceiveName } from '@concordium/web-sdk';
import { loadAccount, send, testnetClient } from '../../agency/src/chain.ts';
import type { ContractRef } from './message.ts';

export interface Keeper {
    defaultAfterMs: number;
    markDefault(pool: ContractRef, borrower: string): Promise<void>;
}

export class GrpcKeeper implements Keeper {
    readonly defaultAfterMs: number;
    readonly #account;
    readonly #client = testnetClient();

    constructor(accountName: string, defaultAfterMs: number) {
        this.#account = loadAccount(accountName);
        this.defaultAfterMs = defaultAfterMs;
    }

    async markDefault(pool: ContractRef, borrower: string): Promise<void> {
        const o = await send(this.#client, this.#account, AccountTransactionType.Update, {
            amount: CcdAmount.zero(),
            address: ContractAddress.create(pool.index, pool.subindex),
            receiveName: ReceiveName.fromString('p2p-lending.markDefault'),
            message: Parameter.fromBuffer(Uint8Array.from(AccountAddress.fromBase58(borrower).decodedAddress).buffer),
            maxContractExecutionEnergy: Energy.create(10_000),
        });
        const s = o.summary as { type?: string; transactionType?: string } | null;
        if (s?.type !== 'accountTransaction' || s.transactionType !== 'update') throw new Error(`markDefault rejected for ${borrower}`);
    }
}
