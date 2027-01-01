export interface PumpFacts {
    mint: string;
    name: string;
    symbol: string;
    uri: string;
    supply: string;
    mintAuthority: string | null;
    freezeAuthority: string | null;
    metadataAuthority: string | null;
    creator: string;
    creatorPercent: number;
    curvePercent: number;
    /** Share of the curve's sale allocation already bought, 0–100. */
    progress: number;
    complete: boolean;
}
export declare function receipts(): Receipt[];
import { type Schedule } from './schedule.js';
export { vest, type Schedule } from './schedule.js';
export interface Launch {
    owner: string;
    name: string;
    symbol: string;
    supply: string;
    decimals: number;
    commitment: string;
    uri?: string;
    /** Classic SPL stores the name and symbol in the public memo only. */
    classic?: boolean;
}
export interface Memo {
    owner: string;
    mint: string;
    commitment: string;
}
export interface Vesting extends Schedule {
    owner: string;
    mint: string;
    recipient: string;
}
export type Operation = 'launch' | 'pump' | 'memo' | 'vesting' | 'claim';
export type Intent = {
    kind: 'launch';
    input: Launch;
} | {
    kind: 'pump';
    input: {
        owner: string;
        mint: string;
        name: string;
        symbol: string;
        uri: string;
    };
} | {
    kind: 'memo';
    input: Memo;
} | {
    kind: 'vesting';
    input: Vesting;
    nonce: number;
} | {
    kind: 'claim';
    input: {
        owner: string;
        stream: string;
        amount: string;
    };
    previous: string;
    fee: string;
};
export type Outcome = 'pending' | 'confirmed' | 'finalized' | 'failed' | 'expired' | 'unresolved';
export interface Receipt {
    version: 1;
    network: 'devnet';
    signature: string;
    owner: string;
    mint: string;
    stream?: string;
    intent: Intent;
    digest: string;
    messageHash: string;
    blockhash: string;
    lastValidBlockHeight: number;
    feeLamports: number;
    debitLamports: number;
    tokenDebit?: string;
    submittedAt: number;
    status: Outcome;
    detail: string;
    slot?: number;
}
export type Guard = () => Promise<void>;
export type Approval = {
    digest: string;
    guard: Guard;
    current: () => boolean;
};
export interface StreamView {
    mint: string;
    recipient: string;
    sender: string;
    stream: string;
    decimals: number;
    total: string;
    withdrawn: string;
    remaining: string;
    available: string;
    closed: boolean;
    first: string;
    end: string;
    slot: number;
}
export interface Preview {
    readonly kind: Operation;
    readonly program: string;
    readonly recipient?: string;
    readonly amount?: string;
    readonly feeTokens?: string;
    readonly first?: string;
    readonly end?: string;
    readonly limitLamports: number;
    readonly mintProgram?: string;
    readonly streamInfo?: StreamView;
    readonly owner: string;
    readonly mint: string;
    readonly base64: string;
    readonly lastValidBlockHeight: number;
    readonly feeLamports: number;
    /** Known account rent paid directly by the launch instruction. */
    readonly rentLamports: number;
    /** Net SOL debit observed in simulation, including fees, rent and protocol costs. */
    readonly estimatedDebitLamports: number;
    /** Total token debit including Streamflow fees, set only for vesting. */
    readonly tokenDebit?: string;
    readonly stream?: string;
    readonly tokenMetadata?: {
        readonly name: string;
        readonly symbol: string;
        readonly uri: string;
    };
    readonly explorer: string;
}
export declare function assertDevnet(): Promise<void>;
export declare function buildLaunch(input: Launch): Promise<Preview>;
export declare function buildPumpLaunch(input: {
    owner: string;
    name: string;
    symbol: string;
    uri: string;
}): Promise<Preview>;
/** A memo proves the wallet made a statement. It does not prove creator status. */
export declare function buildMemo(input: Memo): Promise<Preview>;
/** Streamflow V2 metadata PDA avoids a secondary signer. No revocation or transfer rights. */
export declare function buildVesting(input: Vesting): Promise<Preview>;
export declare function inspectStream(address: string): Promise<StreamView>;
export declare function inspectPump(address: string): Promise<PumpFacts>;
export declare function buildClaim(input: {
    stream: string;
    owner: string;
    amount: string;
}): Promise<Preview>;
/** Call directly from the Connect button. Does not request any transaction. */
export declare function connectDevnet(guard: Guard): Promise<string>;
export declare function refreshReceipt(signature: string): Promise<Receipt>;
/** A signature alone can prove chain status, never the original off-chain intent. */
export declare function lookupSignature(signature: string): Promise<{
    status: string;
    detail: string;
}>;
export declare function submitDevnet(q: Preview, approval: Approval): Promise<Receipt>;
