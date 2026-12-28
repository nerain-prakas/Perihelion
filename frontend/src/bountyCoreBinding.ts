import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}




export type Op = {tag: "Lt", values: void} | {tag: "Le", values: void} | {tag: "Gt", values: void} | {tag: "Ge", values: void};

export type Node = {tag: "Compare", values: readonly [Op, Indicator, Indicator]} | {tag: "And", values: void} | {tag: "Or", values: void};


export interface Rule {
  postfix: Array<Node>;
  target: u32;
}


export interface Claim {
  author: string;
  expires: u64;
  params: Params;
  path: Array<i32>;
  stake: i128;
  status: Status;
  step_cap: u32;
  strategy: Strategy;
  warmup: Array<i128>;
}


export interface Params {
  drift_bps: u32;
  k: u32;
  limit_bps: u32;
  path_len: u32;
}

export type Status = {tag: "Live", values: void} | {tag: "Refuted", values: void} | {tag: "SelfRefuted", values: void} | {tag: "Survived", values: void};


export interface Preview {
  max_drawdown_bps: u32;
  trace: Array<TraceTick>;
}



export interface Strategy {
  cooldown_ticks: u32;
  fee_bps: u32;
  min_trade_bps: u32;
  rules: Array<Rule>;
}


export type Indicator = {tag: "Constant", values: readonly [i128]} | {tag: "Price", values: void} | {tag: "Position", values: void} | {tag: "Sma", values: readonly [u32]} | {tag: "Return", values: readonly [u32]} | {tag: "High", values: readonly [u32]} | {tag: "Low", values: readonly [u32]};

export type OutcomeV2 = {tag: "Live", values: void} | {tag: "Refuted", values: readonly [string]} | {tag: "SelfRefuted", values: void} | {tag: "Survived", values: void};


export interface TraceTick {
  drawdown_bps: u32;
  equity: i128;
  fees: i128;
  position: u32;
  price: i128;
}



export interface Client {
  /**
   * Construct and simulate a token transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  token: (options?: MethodOptions) => Promise<AssembledTransaction<string>>

  /**
   * Construct and simulate a refute transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  refute: ({id, attacker, path}: {id: u64, attacker: string, path: Array<i32>}, options?: MethodOptions) => Promise<AssembledTransaction<u32>>

  /**
   * Construct and simulate a outcome transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  outcome: ({id}: {id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Option<OutcomeV2>>>

  /**
   * Construct and simulate a preview transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Replays without changing claim state or transferring funds.
   */
  preview: ({id, path}: {id: u64, path: Array<i32>}, options?: MethodOptions) => Promise<AssembledTransaction<Preview>>

  /**
   * Construct and simulate a version transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  version: (options?: MethodOptions) => Promise<AssembledTransaction<u32>>

  /**
   * Construct and simulate a keep_alive transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Permissionless TTL extension for active claims and retained break paths.
   */
  keep_alive: ({id}: {id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a claim_status transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  claim_status: ({id}: {id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Option<Claim>>>

  /**
   * Construct and simulate a commit_claim transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  commit_claim: ({author, rules, params, stake, duration}: {author: string, rules: Strategy, params: Params, stake: i128, duration: u64}, options?: MethodOptions) => Promise<AssembledTransaction<u64>>

  /**
   * Construct and simulate a settle_expiry transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  settle_expiry: ({id}: {id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a hall_of_breaks transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Scans up to `limit` claim IDs starting at `start`; callers advance by
   * the scanned ID range, not by the number of returned refutations.
   */
  hall_of_breaks: ({start, limit}: {start: u64, limit: u32}, options?: MethodOptions) => Promise<AssembledTransaction<Array<readonly [u64, Claim]>>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {recorder, token, treasury, window}: {recorder: string, token: string, treasury: string, window: u32},
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({recorder, token, treasury, window}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAgAAAAAAAAAAAAAAAk9wAAAAAAAEAAAAAAAAAAAAAAACTHQAAAAAAAAAAAAAAAAAAkxlAAAAAAAAAAAAAAAAAAJHdAAAAAAAAAAAAAAAAAACR2UAAA==",
        "AAAAAgAAAAAAAAAAAAAABE5vZGUAAAADAAAAAQAAAAAAAAAHQ29tcGFyZQAAAAADAAAH0AAAAAJPcAAAAAAH0AAAAAlJbmRpY2F0b3IAAAAAAAfQAAAACUluZGljYXRvcgAAAAAAAAAAAAAAAAAAA0FuZAAAAAAAAAAAAAAAAAJPcgAA",
        "AAAAAQAAAAAAAAAAAAAABFJ1bGUAAAACAAAAAAAAAAdwb3N0Zml4AAAAA+oAAAfQAAAABE5vZGUAAAAAAAAABnRhcmdldAAAAAAABA==",
        "AAAAAQAAAAAAAAAAAAAABUNsYWltAAAAAAAACQAAAAAAAAAGYXV0aG9yAAAAAAATAAAAAAAAAAdleHBpcmVzAAAAAAYAAAAAAAAABnBhcmFtcwAAAAAH0AAAAAZQYXJhbXMAAAAAAAAAAAAEcGF0aAAAA+oAAAAFAAAAAAAAAAVzdGFrZQAAAAAAAAsAAAAAAAAABnN0YXR1cwAAAAAH0AAAAAZTdGF0dXMAAAAAAAAAAAAIc3RlcF9jYXAAAAAEAAAAAAAAAAhzdHJhdGVneQAAB9AAAAAIU3RyYXRlZ3kAAAAAAAAABndhcm11cAAAAAAD6gAAAAs=",
        "AAAAAQAAAAAAAAAAAAAABlBhcmFtcwAAAAAABAAAAAAAAAAJZHJpZnRfYnBzAAAAAAAABAAAAAAAAAABawAAAAAAAAQAAAAAAAAACWxpbWl0X2JwcwAAAAAAAAQAAAAAAAAACHBhdGhfbGVuAAAABA==",
        "AAAAAgAAAAAAAAAAAAAABlN0YXR1cwAAAAAABAAAAAAAAAAAAAAABExpdmUAAAAAAAAAAAAAAAdSZWZ1dGVkAAAAAAAAAAAAAAAAC1NlbGZSZWZ1dGVkAAAAAAAAAAAAAAAACFN1cnZpdmVk",
        "AAAAAQAAAAAAAAAAAAAAB1ByZXZpZXcAAAAAAgAAAAAAAAAQbWF4X2RyYXdkb3duX2JwcwAAAAQAAAAAAAAABXRyYWNlAAAAAAAD6gAAB9AAAAAJVHJhY2VUaWNrAAAA",
        "AAAABQAAAAAAAAAAAAAAB1JlZnV0ZWQAAAAAAQAAAAdyZWZ1dGVkAAAAAAMAAAAAAAAACGNsYWltX2lkAAAABgAAAAEAAAAAAAAACGF0dGFja2VyAAAAEwAAAAAAAAAAAAAAEG1heF9kcmF3ZG93bl9icHMAAAAEAAAAAAAAAAI=",
        "AAAAAQAAAAAAAAAAAAAACFN0cmF0ZWd5AAAABAAAAAAAAAAOY29vbGRvd25fdGlja3MAAAAAAAQAAAAAAAAAB2ZlZV9icHMAAAAABAAAAAAAAAANbWluX3RyYWRlX2JwcwAAAAAAAAQAAAAAAAAABXJ1bGVzAAAAAAAD6gAAB9AAAAAEUnVsZQ==",
        "AAAABQAAAAAAAAAAAAAACFN1cnZpdmVkAAAAAQAAAAhzdXJ2aXZlZAAAAAIAAAAAAAAACGNsYWltX2lkAAAABgAAAAEAAAAAAAAABmF1dGhvcgAAAAAAEwAAAAAAAAAC",
        "AAAAAgAAAAAAAAAAAAAACUluZGljYXRvcgAAAAAAAAcAAAABAAAAAAAAAAhDb25zdGFudAAAAAEAAAALAAAAAAAAAAAAAAAFUHJpY2UAAAAAAAAAAAAAAAAAAAhQb3NpdGlvbgAAAAEAAAAAAAAAA1NtYQAAAAABAAAABAAAAAEAAAAAAAAABlJldHVybgAAAAAAAQAAAAQAAAABAAAAAAAAAARIaWdoAAAAAQAAAAQAAAABAAAAAAAAAANMb3cAAAAAAQAAAAQ=",
        "AAAAAgAAAAAAAAAAAAAACU91dGNvbWVWMgAAAAAAAAQAAAAAAAAAAAAAAARMaXZlAAAAAQAAAAAAAAAHUmVmdXRlZAAAAAABAAAAEwAAAAAAAAAAAAAAC1NlbGZSZWZ1dGVkAAAAAAAAAAAAAAAACFN1cnZpdmVk",
        "AAAAAQAAAAAAAAAAAAAACVRyYWNlVGljawAAAAAAAAUAAAAAAAAADGRyYXdkb3duX2JwcwAAAAQAAAAAAAAABmVxdWl0eQAAAAAACwAAAAAAAAAEZmVlcwAAAAsAAAAAAAAACHBvc2l0aW9uAAAABAAAAAAAAAAFcHJpY2UAAAAAAAAL",
        "AAAABQAAAAAAAAAAAAAAC1NlbGZSZWZ1dGVkAAAAAAEAAAAMc2VsZl9yZWZ1dGVkAAAAAwAAAAAAAAAIY2xhaW1faWQAAAAGAAAAAQAAAAAAAAAGYXV0aG9yAAAAAAATAAAAAAAAAAAAAAAQbWF4X2RyYXdkb3duX2JwcwAAAAQAAAAAAAAAAg==",
        "AAAABQAAAAAAAAAAAAAADkNsYWltQ29tbWl0dGVkAAAAAAABAAAAD2NsYWltX2NvbW1pdHRlZAAAAAADAAAAAAAAAAhjbGFpbV9pZAAAAAYAAAABAAAAAAAAAAZhdXRob3IAAAAAABMAAAAAAAAAAAAAAAVzdGFrZQAAAAAAAAsAAAAAAAAAAg==",
        "AAAAAAAAAAAAAAAFdG9rZW4AAAAAAAAAAAAAAQAAABM=",
        "AAAAAAAAAAAAAAAGcmVmdXRlAAAAAAADAAAAAAAAAAJpZAAAAAAABgAAAAAAAAAIYXR0YWNrZXIAAAATAAAAAAAAAARwYXRoAAAD6gAAAAUAAAABAAAABA==",
        "AAAAAAAAAAAAAAAHb3V0Y29tZQAAAAABAAAAAAAAAAJpZAAAAAAABgAAAAEAAAPoAAAH0AAAAAlPdXRjb21lVjIAAAA=",
        "AAAAAAAAADtSZXBsYXlzIHdpdGhvdXQgY2hhbmdpbmcgY2xhaW0gc3RhdGUgb3IgdHJhbnNmZXJyaW5nIGZ1bmRzLgAAAAAHcHJldmlldwAAAAACAAAAAAAAAAJpZAAAAAAABgAAAAAAAAAEcGF0aAAAA+oAAAAFAAAAAQAAB9AAAAAHUHJldmlldwA=",
        "AAAAAAAAAAAAAAAHdmVyc2lvbgAAAAAAAAAAAQAAAAQ=",
        "AAAAAAAAAEhQZXJtaXNzaW9ubGVzcyBUVEwgZXh0ZW5zaW9uIGZvciBhY3RpdmUgY2xhaW1zIGFuZCByZXRhaW5lZCBicmVhayBwYXRocy4AAAAKa2VlcF9hbGl2ZQAAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAAA",
        "AAAAAAAAAAAAAAAMY2xhaW1fc3RhdHVzAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6AAAB9AAAAAFQ2xhaW0AAAA=",
        "AAAAAAAAAAAAAAAMY29tbWl0X2NsYWltAAAABQAAAAAAAAAGYXV0aG9yAAAAAAATAAAAAAAAAAVydWxlcwAAAAAAB9AAAAAIU3RyYXRlZ3kAAAAAAAAABnBhcmFtcwAAAAAH0AAAAAZQYXJhbXMAAAAAAAAAAAAFc3Rha2UAAAAAAAALAAAAAAAAAAhkdXJhdGlvbgAAAAYAAAABAAAABg==",
        "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAACHJlY29yZGVyAAAAEwAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAAAAAAh0cmVhc3VyeQAAABMAAAAAAAAABndpbmRvdwAAAAAABAAAAAA=",
        "AAAAAAAAAAAAAAANc2V0dGxlX2V4cGlyeQAAAAAAAAEAAAAAAAAAAmlkAAAAAAAGAAAAAA==",
        "AAAAAAAAAIZTY2FucyB1cCB0byBgbGltaXRgIGNsYWltIElEcyBzdGFydGluZyBhdCBgc3RhcnRgOyBjYWxsZXJzIGFkdmFuY2UgYnkKdGhlIHNjYW5uZWQgSUQgcmFuZ2UsIG5vdCBieSB0aGUgbnVtYmVyIG9mIHJldHVybmVkIHJlZnV0YXRpb25zLgAAAAAADmhhbGxfb2ZfYnJlYWtzAAAAAAACAAAAAAAAAAVzdGFydAAAAAAAAAYAAAAAAAAABWxpbWl0AAAAAAAABAAAAAEAAAPqAAAD7QAAAAIAAAAGAAAH0AAAAAVDbGFpbQAAAA==" ]),
      options
    )
  }
  public readonly fromJSON = {
    token: this.txFromJSON<string>,
        refute: this.txFromJSON<u32>,
        outcome: this.txFromJSON<Option<OutcomeV2>>,
        preview: this.txFromJSON<Preview>,
        version: this.txFromJSON<u32>,
        keep_alive: this.txFromJSON<null>,
        claim_status: this.txFromJSON<Option<Claim>>,
        commit_claim: this.txFromJSON<u64>,
        settle_expiry: this.txFromJSON<null>,
        hall_of_breaks: this.txFromJSON<Array<readonly [u64, Claim]>>
  }
}