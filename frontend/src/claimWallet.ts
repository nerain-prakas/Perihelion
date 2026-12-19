import {getNetwork, isConnected, requestAccess, signTransaction} from '@stellar/freighter-api';
import {Networks} from '@stellar/stellar-sdk';
import {Client} from '../../bindings/perihelion-core/src/index';

export async function connectWallet() {
  if (!(await isConnected()).isConnected) throw Error('Open this page in a browser with Freighter installed and unlocked.');
  const access = await requestAccess();
  if (access.error || !access.address) throw Error(access.error?.message || 'Freighter access was denied.');
  await checkNetwork();
  return access.address;
}

async function checkNetwork() {
  const network = await getNetwork();
  if (network.networkPassphrase !== Networks.TESTNET) throw Error('Switch Freighter to Stellar Testnet.');
}

export async function claimClient(publicKey: string) {
  await checkNetwork();
  const response = await fetch('/api/deployment');
  if (!response.ok) throw Error('Could not load the Testnet deployment.');
  const {contract} = await response.json() as {contract:string};
  return new Client({
    publicKey, contractId:contract, networkPassphrase:Networks.TESTNET,
    rpcUrl:'https://soroban-testnet.stellar.org',
    signTransaction: async (xdr, options) => {
      await checkNetwork();
      return signTransaction(xdr, {...options, address:publicKey, networkPassphrase:Networks.TESTNET});
    },
  });
}

const horizon = 'https://horizon-testnet.stellar.org';

type NativeBalance = {asset_type:string; balance:string; selling_liabilities?:string};
type HorizonAccount = {subentry_count:number; num_sponsoring:number; num_sponsored:number; balances:NativeBalance[]};

function stroops(amount: string) {
  const [whole, fractional = ''] = amount.split('.');
  return BigInt(whole) * 10_000_000n + BigInt(fractional.padEnd(7, '0'));
}

export function xlm(amount: bigint) {
  const fraction = String(amount % 10_000_000n).padStart(7, '0').replace(/0+$/, '');
  return String(amount / 10_000_000n) + (fraction ? '.' + fraction : '');
}

export async function accountFunds(address: string) {
  const [accountResponse, ledgerResponse] = await Promise.all([
    fetch(horizon + '/accounts/' + encodeURIComponent(address)),
    fetch(horizon + '/ledgers?order=desc&limit=1'),
  ]);
  const missing = accountResponse.status === 404;
  if ((!missing && !accountResponse.ok) || !ledgerResponse.ok) throw Error('Could not check your Testnet balance and reserve. Try again.');
  const ledger = await ledgerResponse.json() as {_embedded:{records:{base_reserve_in_stroops:number}[]}};
  const base = BigInt(ledger._embedded.records[0].base_reserve_in_stroops);
  const account = missing ? null : await accountResponse.json() as HorizonAccount;
  const native = account?.balances.find(balance => balance.asset_type === 'native');
  return {
    missing,
    balance:stroops(native?.balance ?? '0'),
    reserve:base * BigInt(account ? 2 + account.subentry_count + account.num_sponsoring - account.num_sponsored : 2),
    liabilities:stroops(native?.selling_liabilities ?? '0'),
  };
}

export function friendbot(address: string) {
  return 'https://friendbot.stellar.org/?addr=' + encodeURIComponent(address);
}
