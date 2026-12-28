import {useState} from 'react';
import {getAddress, getNetwork, signTransaction} from '@stellar/freighter-api';
import {Networks} from '@stellar/stellar-sdk';
import {Client as CoreClient} from './bountyCoreBinding';
import {Client as PoolClient} from './bountyPoolBinding';
import {accountFunds, connectWallet, xlm} from './claimWallet';
import {VStack} from '@astryxdesign/core/Layout';
import {Text, Heading} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Button} from '@astryxdesign/core/Button';
import {Section} from '@astryxdesign/core/Section';

// Only pass a reviewed deployment manifest. User-supplied addresses are not a trust anchor.
export type BountyDeployment = Readonly<{core:string; pool:string; token:string}>;
const nativeToken = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const rpcUrl = 'https://soroban-testnet.stellar.org';
async function retryAccountRead<T>(operation:()=>Promise<T>):Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt >= 2 || !(error instanceof Error) || !error.message.startsWith('Account not found:')) throw error;
      await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
}
type Action = 'contribute' | 'finalize' | 'claim_bounty' | 'claim_refund';
type PoolTx = Awaited<ReturnType<PoolClient['contribute']>>;
type Snapshot = {status:string; outcome:string; expires:bigint; state:string; recipient:string | undefined; total:bigint; outstanding:bigint; contribution:bigint};
type Quote = {tx:PoolTx; action:Action; amount:bigint; fee:bigint; funds:Awaited<ReturnType<typeof accountFunds>>; id:string; wallet:string; manifest:string; time:number; snapshot:Snapshot};

async function checkWallet(wallet:string) {
  const [network, current] = await Promise.all([getNetwork(), getAddress()]);
  if (network.networkPassphrase !== Networks.TESTNET) throw Error('Switch Freighter to Stellar Testnet.');
  if (current.error || current.address !== wallet) throw Error('Wallet account changed. Reconnect and estimate again.');
}
function idValue(id:string) {
  if (!/^(0|[1-9]\d*)$/.test(id) || BigInt(id) > 18446744073709551615n) throw Error('Enter a valid V2 claim ID.');
  return BigInt(id);
}
function parseAmount(amount:string) {
  if (!/^(0|[1-9]\d*)(\.\d{1,7})?$/.test(amount)) throw Error('Enter an XLM amount with at most seven decimals.');
  const [whole, fraction = ''] = amount.split('.');
  const value = BigInt(whole)*10000000n + BigInt(fraction.padEnd(7, '0'));
  if (value <= 0n || value >= (1n << 127n)) throw Error('Enter a positive amount.');
  return value;
}
function clients(deployment:BountyDeployment, wallet:string) {
  const options = {publicKey:wallet, networkPassphrase:Networks.TESTNET, rpcUrl, signTransaction:async (xdr:string, options?:{networkPassphrase?:string; address?:string}) => {
    await checkWallet(wallet);
    return signTransaction(xdr, {...options, address:wallet, networkPassphrase:Networks.TESTNET});
  }};
  return {core:new CoreClient({...options, contractId:deployment.core}), pool:new PoolClient({...options, contractId:deployment.pool})};
}
async function inspect(deployment:BountyDeployment, wallet:string, id:bigint):Promise<Snapshot> {
  if (deployment.token !== nativeToken) throw Error('Only the Testnet native XLM token is supported.');
  await checkWallet(wallet);
  const {core, pool} = clients(deployment, wallet);
  const [poolCore, poolToken, coreToken, version, claim, outcome] = await Promise.all([retryAccountRead(() => pool.core()), retryAccountRead(() => pool.token()), retryAccountRead(() => core.token()), retryAccountRead(() => core.version()), retryAccountRead(() => core.claim_status({id})), retryAccountRead(() => core.outcome({id}))]);
  if (poolCore.result !== deployment.core || poolToken.result !== deployment.token || coreToken.result !== deployment.token || version.result !== 2) throw Error('Deployment does not match the configured V2 core and token.');
  if (!claim.result || !outcome.result) throw Error('This V2 core has no claim with that ID.');
  const [status, contribution] = await Promise.all([retryAccountRead(() => pool.pool_status({id})), retryAccountRead(() => pool.contribution({id, contributor:wallet}))]);
  return {status:claim.result.status.tag, outcome:outcome.result.tag, expires:claim.result.expires, state:status.result.state.tag, recipient:status.result.state.tag === 'Payable' || status.result.state.tag === 'Paid' ? status.result.state.values[0] : undefined, total:status.result.total, outstanding:status.result.outstanding, contribution:contribution.result};
}

/** Experimental Testnet pool. V2 claim IDs are separate from the existing website claims. */
export default function BountyV2({deployment}:{deployment?:BountyDeployment}) {
  const [wallet, setWallet] = useState('');
  const [id, setId] = useState('');
  const [amount, setAmount] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [quote, setQuote] = useState<Quote>();
  const [snapshotKey, setSnapshotKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const manifest = deployment ? JSON.stringify(deployment) : '';
  async function run(fn:()=>Promise<void>) {setBusy(true); setMessage(''); try {await fn();} catch (error) {setQuote(undefined); setMessage(error instanceof Error ? error.message : 'Testnet request failed.');} finally {setBusy(false);}}
  async function load() {
    if (!deployment) throw Error('No reviewed V2 Testnet deployment is configured.');
    setQuote(undefined); setSnapshot(undefined);
    setSnapshot(await inspect(deployment, wallet, idValue(id))); setSnapshotKey(JSON.stringify([manifest, wallet, id]));
  }
  async function estimate(action:Action) {
    if (!deployment) throw Error('No reviewed V2 Testnet deployment is configured.');
    setQuote(undefined);
    const claimId = idValue(id), current = await inspect(deployment, wallet, claimId);
    setSnapshot(current); setSnapshotKey(JSON.stringify([manifest, wallet, id]));
    const value = action === 'contribute' ? parseAmount(amount) : 0n;
    if (action === 'contribute' && (current.status !== 'Live' || current.outcome !== 'Live' || current.state !== 'Open' || current.expires * 1000n <= BigInt(Date.now()))) throw Error('This V2 claim is not open for contributions.');
    const funds = await accountFunds(wallet);
    if (funds.missing) throw Error('Fund your Testnet wallet before estimating.');
    const {pool} = clients(deployment, wallet);
    const tx = await retryAccountRead(() => action === 'contribute' ? pool.contribute({id:claimId, contributor:wallet, amount:value}) : action === 'finalize' ? pool.finalize({id:claimId}) : action === 'claim_bounty' ? pool.claim_bounty({id:claimId}) : pool.claim_refund({id:claimId, contributor:wallet}));
    if (!tx.built) throw Error('Testnet did not provide a fee estimate.');
    const fee = BigInt(tx.built.fee);
    if (funds.balance < funds.reserve + funds.liabilities + value + fee) throw Error('Insufficient Testnet XLM for amount, reserve, liabilities and estimated fee.');
    await checkWallet(wallet);
    setQuote({tx, action, amount:value, fee, funds, id, wallet, manifest, time:Date.now(), snapshot:current});
  }
  async function sign() {
    if (!deployment || !quote || quote.id !== id || quote.wallet !== wallet || quote.manifest !== manifest || Date.now()-quote.time > 60000) throw Error('Estimate again before signing.');
    await checkWallet(wallet);
    const current = await inspect(deployment, wallet, idValue(id));
    if (Object.keys(current).some(key => current[key as keyof Snapshot] !== quote.snapshot[key as keyof Snapshot])) throw Error('Claim or pool changed. Estimate again.');
    if (quote.action === 'contribute' && current.expires * 1000n <= BigInt(Date.now())) throw Error('Claim expired. Estimate again.');
    const funds = await accountFunds(wallet);
    if (funds.missing || funds.balance < funds.reserve + funds.liabilities + quote.amount + quote.fee) throw Error('Balance changed. Estimate again.');
    if (Date.now() - quote.time > 60000) throw Error('Estimate expired. Estimate again.');
    await checkWallet(wallet);
    setQuote(undefined);
    const sent = await quote.tx.signAndSend();
    if (sent.getTransactionResponse?.status !== 'SUCCESS') throw Error('Transaction was not confirmed successful. Check the wallet and Testnet before retrying.');
    setMessage(`Confirmed on Testnet: ${sent.sendTransactionResponse?.hash ?? 'transaction'}`);
    try { setSnapshot(await inspect(deployment, wallet, idValue(id))); setSnapshotKey(JSON.stringify([manifest, wallet, id])); }
    catch { setSnapshot(undefined); setMessage('Transaction confirmed on Testnet. Refresh the claim to update its status.'); }
  }
  return <Section><VStack gap={3}>
    <Heading level={2}>Experimental V2 bounty · Testnet</Heading>
    {!deployment ? <Text>No reviewed V2 deployment is configured. Bounty actions are disabled.</Text> : <>
      <Text>One bounty payout has been verified on Testnet. Live refund testing and independent security review remain outstanding. Use Testnet XLM only. V2 claim IDs are separate from the existing claims above; the website does not yet create V2 claims.</Text>
      <Text>V2 core: {deployment.core}</Text><Text>Bounty pool: {deployment.pool}</Text><Text>Token: {deployment.token}</Text>
      {wallet ? <Text>Wallet: {wallet}</Text> : <Button label="Connect Testnet wallet" isDisabled={busy} clickAction={() => run(async () => setWallet(await connectWallet()))}/>}
      <TextInput label="V2 claim ID" value={id} isDisabled={busy} onChange={v => {setId(v); setSnapshot(undefined); setQuote(undefined);}}/>
      <Button label="Inspect V2 claim and bounty" isDisabled={!wallet || busy} clickAction={() => run(load)}/>
      {snapshot && snapshotKey === JSON.stringify([manifest, wallet, id]) && <><Text>Claim: {snapshot.status} · outcome: {snapshot.outcome} · expires at Unix {String(snapshot.expires)}</Text><Text>Pool: {snapshot.state} · total {xlm(snapshot.total)} XLM · outstanding {xlm(snapshot.outstanding)} XLM</Text><Text>Your contribution: {xlm(snapshot.contribution)} XLM</Text>{snapshot.recipient && <Text>Bounty recipient: {snapshot.recipient}</Text>}
        <TextInput label="Contribution (XLM)" value={amount} isDisabled={busy} onChange={v => {setAmount(v); setQuote(undefined);}}/>
        {(['contribute','finalize','claim_bounty','claim_refund'] as const).map(action => <Button key={action} label={`Estimate ${action.replace('_',' ')}`} isDisabled={busy} clickAction={() => run(() => estimate(action))}/>)}
      </>}
      {quote && quote.manifest === manifest && <><Text>Review: {quote.action.replace('_',' ')} · V2 claim {quote.id} · amount {xlm(quote.amount)} XLM</Text><Text>Balance {xlm(quote.funds.balance)} XLM · reserve {xlm(quote.funds.reserve)} XLM · liabilities {xlm(quote.funds.liabilities)} XLM · estimated fee {xlm(quote.fee)} XLM</Text>{quote.action === 'claim_bounty' && <Text>The bounty is paid to {quote.snapshot.recipient}, even if another wallet submits the transaction.</Text>}<Text>This estimate expires after 60 seconds. Your wallet will ask you to approve the transaction.</Text><Button label="Approve in wallet and submit" isDisabled={busy} clickAction={() => run(sign)}/></>}
    </>}
    {message && <Text>{message}</Text>}
  </VStack></Section>;
}
