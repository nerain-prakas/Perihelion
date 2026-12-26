import './env.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const run = promisify(execFile);
export const stellarCli = process.env.STELLAR_CLI || (process.platform === 'win32' ? path.join(root, '.tools', 'stellar', 'stellar.exe') : 'stellar');
export const stellarConfigDir = process.env.STELLAR_CONFIG_DIR || path.join(root, '.tools', 'stellar', 'config');
export const config = {
  recorder: process.env.RECORDER_CONTRACT_ID || 'CCFLMKHYV7EVT7Q5FUCOHOTQQ4W6PZP37PZURQ54HYU6KA6SRPYGTS2S',
  core: process.env.PERIHELION_CONTRACT_ID || 'CCWEW4GFUQRR5YT3X2NPPC64O4IADEJEW7Y46GMQWZXKZCPHL3J7YQRE',
  source: process.env.STELLAR_SOURCE_ACCOUNT || 'GA46KC7MUFTG7CK2LULHG62ECUOI3TEKOKR6YFUXFXI4EGQBWMVZCYMZ',
};
const windowValue = process.env.PERIHELION_WINDOW;
if (windowValue !== undefined && (!/^\d+$/.test(windowValue) || Number(windowValue) < 2 || Number(windowValue) > 288)) throw new Error('PERIHELION_WINDOW must be an integer between 2 and 288');
const knownWindows = {'CAK6R75HLLE3GYVPUZJY34K6ZSFEGCVLYUQOGNDAUCSYBL736EHHFHFW':13, 'CCWEW4GFUQRR5YT3X2NPPC64O4IADEJEW7Y46GMQWZXKZCPHL3J7YQRE':144};
config.window = windowValue === undefined ? (knownWindows[config.core] ?? null) : Number(windowValue);
if (process.env.STELLAR_NETWORK && process.env.STELLAR_NETWORK !== 'testnet') throw new Error('Only Stellar Testnet is supported');

// Read-only RPC simulation; the source is a public account, never a secret.
export async function readContract(contract, method, args = []) {
  const { stdout } = await run(stellarCli, [
    '--quiet', 'contract', 'invoke', '--id', contract, '--source', config.source,
    '--config-dir', stellarConfigDir,
    '--network', 'testnet', '--send', 'no', '--', method, ...args,
  ], { cwd: root, timeout: 30000, maxBuffer: 2_000_000 });
  return JSON.parse(stdout);
}
