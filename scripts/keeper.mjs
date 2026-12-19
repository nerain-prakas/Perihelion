import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {stellarCli, stellarConfigDir} from '../backend/src/stellar.mjs';

// Testnet-only keeper. The contract rejects stale and duplicate observations.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contract = process.env.PERIHELION_TICK_CONTRACT;
if (!contract) throw new Error('Set PERIHELION_TICK_CONTRACT to the Testnet tick contract');
const interval = Number(process.env.KEEPER_INTERVAL_SEC || 300);
if (!Number.isInteger(interval) || interval < 60) throw new Error('KEEPER_INTERVAL_SEC must be an integer >= 60');

function poke() {
  execFile(stellarCli, [
    'contract', 'invoke', '--id', contract, '--source', process.env.KEEPER_IDENTITY || 'perihelion-g1',
    '--config-dir', stellarConfigDir,
    '--network', 'testnet', '--send', 'yes', '--', 'poke',
  ], { cwd: root, timeout: 120000 }, (error, stdout, stderr) => {
    console.log(new Date().toISOString(), error ? `poke failed: ${stderr.trim()}` : stdout.trim());
    setTimeout(poke, interval * 1000);
  });
}
poke();
