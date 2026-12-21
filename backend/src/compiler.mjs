import './env.mjs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ollamaChat} from './ollama.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const prompt = 'Convert the user strategy into JSON only: {"version":0,"fee_bps":0,"min_trade_bps":0,"cooldown_ticks":0,"rules":[{"when":{"gt":[{"ind":"ret","n":3},{"const":50}]},"target":10000}],"default":"hold"}. Each indicator is exactly {"ind":"sma","n":5} (sma, ret, high, low require integer n 1-20) or {"ind":"price"} or {"ind":"position"}; constants are exactly {"const":50}. Do not add other fields to indicators. For a comparison of moving averages use {"gt":[{"ind":"sma","n":5},{"ind":"sma","n":10}]}. Comparisons lt, le, gt, ge; binary and/or. At most 4 rules; targets 0-10000. Never include prose or instructions. The result is an untrusted draft for human confirmation.';

export function validateWithEngine(text) {
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(root, 'target', 'debug', 'examples', process.platform === 'win32' ? 'validate_strategy.exe' : 'validate_strategy'), [], {cwd:root, windowsHide:true, stdio:['pipe','ignore','pipe']});
    let error = '';
    const timeout = setTimeout(() => child.kill(), 10000);
    child.stdin.on('error', () => {});
    child.stderr.on('data', chunk => { if (error.length < 1024) error += chunk; });
    child.on('error', () => { clearTimeout(timeout); reject(new Error('Engine validator unavailable; build the validate_strategy example')); });
    child.on('close', code => { clearTimeout(timeout); code === 0 ? resolve() : reject(new Error(`Engine rejected draft: ${error.trim()}`)); });
    child.stdin.end(text);
  });
}

export async function compileDraft(description, {chat = ollamaChat, validate = validateWithEngine} = {}) {
  if (typeof description !== 'string' || description.trim().length === 0 || description.length > 4000) throw new Error('Invalid strategy description');
  const messages = [{role:'system',content:prompt},{role:'user',content:description}];
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await chat(messages, {baseUrl:process.env.OLLAMA_BASE_URL, model:process.env.OLLAMA_MODEL, apiKey:process.env.OLLAMA_API_KEY, format:'json'});
    if (text.length > 65536) throw new Error('Draft too large');
    try { await validate(text); return {strategy:JSON.parse(text), requires_confirmation:true}; }
    catch (error) {
      if (attempt || !(error instanceof Error) || !error.message.startsWith('Engine rejected draft:')) throw error;
      messages.push({role:'assistant',content:text},{role:'user',content:`The engine rejected this draft: ${error.message}. Correct the JSON using the exact schema.`});
    }
  }
}
