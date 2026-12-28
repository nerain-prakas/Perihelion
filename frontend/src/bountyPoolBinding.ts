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




export type PoolState = {tag: "Open", values: void} | {tag: "Payable", values: readonly [string]} | {tag: "Paid", values: readonly [string]} | {tag: "Refundable", values: void};


export interface PoolStatus {
  outstanding: i128;
  state: PoolState;
  total: i128;
}

export interface Client {
  /**
   * Construct and simulate a core transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  core: (options?: MethodOptions) => Promise<AssembledTransaction<string>>

  /**
   * Construct and simulate a token transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  token: (options?: MethodOptions) => Promise<AssembledTransaction<string>>

  /**
   * Construct and simulate a finalize transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  finalize: ({id}: {id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a contribute transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  contribute: ({id, contributor, amount}: {id: u64, contributor: string, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a keep_alive transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  keep_alive: ({id, contributor}: {id: u64, contributor: Option<string>}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a pool_status transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  pool_status: ({id}: {id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<PoolStatus>>

  /**
   * Construct and simulate a claim_bounty transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  claim_bounty: ({id}: {id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a claim_refund transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  claim_refund: ({id, contributor}: {id: u64, contributor: string}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a contribution transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  contribution: ({id, contributor}: {id: u64, contributor: string}, options?: MethodOptions) => Promise<AssembledTransaction<i128>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {core, token}: {core: string, token: string},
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
    return ContractClient.deploy({core, token}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAgAAAAAAAAAAAAAACVBvb2xTdGF0ZQAAAAAAAAQAAAAAAAAAAAAAAARPcGVuAAAAAQAAAAAAAAAHUGF5YWJsZQAAAAABAAAAEwAAAAEAAAAAAAAABFBhaWQAAAABAAAAEwAAAAAAAAAAAAAAClJlZnVuZGFibGUAAA==",
        "AAAAAQAAAAAAAAAAAAAAClBvb2xTdGF0dXMAAAAAAAMAAAAAAAAAC291dHN0YW5kaW5nAAAAAAsAAAAAAAAABXN0YXRlAAAAAAAH0AAAAAlQb29sU3RhdGUAAAAAAAAAAAAABXRvdGFsAAAAAAAACw==",
        "AAAAAAAAAAAAAAAEY29yZQAAAAAAAAABAAAAEw==",
        "AAAAAAAAAAAAAAAFdG9rZW4AAAAAAAAAAAAAAQAAABM=",
        "AAAAAAAAAAAAAAAIZmluYWxpemUAAAABAAAAAAAAAAJpZAAAAAAABgAAAAA=",
        "AAAAAAAAAAAAAAAKY29udHJpYnV0ZQAAAAAAAwAAAAAAAAACaWQAAAAAAAYAAAAAAAAAC2NvbnRyaWJ1dG9yAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAA=",
        "AAAAAAAAAAAAAAAKa2VlcF9hbGl2ZQAAAAAAAgAAAAAAAAACaWQAAAAAAAYAAAAAAAAAC2NvbnRyaWJ1dG9yAAAAA+gAAAATAAAAAA==",
        "AAAAAAAAAAAAAAALcG9vbF9zdGF0dXMAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAH0AAAAApQb29sU3RhdHVzAAA=",
        "AAAAAAAAAAAAAAAMY2xhaW1fYm91bnR5AAAAAQAAAAAAAAACaWQAAAAAAAYAAAAA",
        "AAAAAAAAAAAAAAAMY2xhaW1fcmVmdW5kAAAAAgAAAAAAAAACaWQAAAAAAAYAAAAAAAAAC2NvbnRyaWJ1dG9yAAAAABMAAAAA",
        "AAAAAAAAAAAAAAAMY29udHJpYnV0aW9uAAAAAgAAAAAAAAACaWQAAAAAAAYAAAAAAAAAC2NvbnRyaWJ1dG9yAAAAABMAAAABAAAACw==",
        "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAIAAAAAAAAABGNvcmUAAAATAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAA" ]),
      options
    )
  }
  public readonly fromJSON = {
    core: this.txFromJSON<string>,
        token: this.txFromJSON<string>,
        finalize: this.txFromJSON<null>,
        contribute: this.txFromJSON<null>,
        keep_alive: this.txFromJSON<null>,
        pool_status: this.txFromJSON<PoolStatus>,
        claim_bounty: this.txFromJSON<null>,
        claim_refund: this.txFromJSON<null>,
        contribution: this.txFromJSON<i128>
  }
}