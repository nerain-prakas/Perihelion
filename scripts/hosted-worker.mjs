import {spawn, execFile} from 'node:child_process';
import {mkdir, writeFile, appendFile} from 'node:fs/promises';
import {promisify} from 'node:util';
import path from 'node:path';

const run = promisify(execFile);
const configDir = process.env.STELLAR_CONFIG_DIR || '/tmp/stellar-config';
const identity = process.env.KEEPER_IDENTITY_TOML;
if (!identity) throw new Error('KEEPER_IDENTITY_TOML must contain a funded Testnet identity');
await mkdir(path.join(configDir, 'identity'), {recursive:true, mode:0o700});
await writeFile(path.join(configDir, 'identity', 'perihelion-g1.toml'), identity, {mode:0o600});
const children = ['scripts/keeper.mjs', 'backend/src/indexer.mjs'].map(file => {
  const child = spawn(process.execPath, [file], {stdio:'inherit', env:{...process.env, STELLAR_CONFIG_DIR:configDir}});
  child.on('exit', (code, signal) => { console.error(`${file} stopped (${code ?? signal})`); process.exit(1); });
  child.on('error', error => { console.error(`${file} failed: ${error.message}`); process.exit(1); });
  return child;
});
async function report() {
  try {
    const {stdout} = await run(process.execPath, ['scripts/tick-report.mjs'], {timeout:60000});
    const result = JSON.parse(stdout);
    await appendFile('/var/data/tick-reports.jsonl', JSON.stringify(result) + '\n');
    console.log('Tick report:', JSON.stringify(result));
    if (result.stale) console.error('ALERT: recorder is stale');
  } catch (error) { console.error('ALERT: tick report failed:', error.message); }
  setTimeout(report, 3600000);
}
process.on('SIGTERM', () => { for (const child of children) child.kill('SIGTERM'); process.exit(0); });
report();

