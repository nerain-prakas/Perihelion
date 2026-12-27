import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, readContract } from './stellar.mjs';
import { randomSearch } from './random-attacker.mjs';
import { compileDraft } from './compiler.mjs';
import { llmAttack } from './llm-attacker.mjs';
import { challengeDraft } from './draft-replay.mjs';
import {loadHistory, historyReport} from './history.mjs';

export function isSafeOpenRouterRateLimit(message) {
  const match = /^(OpenRouter model provider is rate limited; try again later|OpenRouter free-model account rate limit reached; try again later|OpenRouter request rate limited; try again later)(?: \(retry in ([1-9]\d{0,4}) seconds\))?$/.exec(message);
  return !!match && (!match[2] || Number(match[2]) <= 86400);
}

// Do not log exception messages, stack traces, URLs, request contents or CLI
// stderr: upstream failures can contain credentials and other private data.
function logUpstreamFailure(route, error) {
  const safeCodes = new Set(['ENOENT', 'EACCES', 'ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER']);
  const names = new Set(['Error', 'TypeError', 'SyntaxError', 'AbortError', 'TimeoutError']);
  const detail = {event:'upstream_failure', route, kind:names.has(error?.name) ? error.name : 'unknown'};
  if (safeCodes.has(error?.code)) detail.code = error.code;
  else if (Number.isInteger(error?.code) && error.code >= 0 && error.code <= 255) detail.exitCode = error.code;
  if (error?.killed === true) detail.killed = true;
  console.error(JSON.stringify(detail));
}

// Claim 0 on this deployment used the documented post-outage window.
function labelCalibration(id, claim) {
  return config.core === 'CAK6R75HLLE3GYVPUZJY34K6ZSFEGCVLYUQOGNDAUCSYBL736EHHFHFW' && String(id) === '0' && claim
    ? {...claim, calibration_note:'calibration includes a known keeper gap'}
    : claim;
}

export function createServer(read = readContract, history = loadHistory, attack = llmAttack) {
  let showdownActive = false;
  return http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const route = /^\/api\/claims\/\d+\/preview$/.test(pathname) ? 'claim_preview' :
      /^\/api\/claims\/\d+\/search$/.test(pathname) ? 'claim_search' :
      /^\/api\/claims\/\d+\/llm-search$/.test(pathname) ? 'claim_llm_search' :
      /^\/api\/claims\//.test(pathname) ? 'claim' :
      ({'/api/ticks':'ticks', '/api/history':'history', '/api/monitor':'monitor', '/api/hall':'hall', '/api/draft/challenge':'draft_challenge'}[pathname] ?? 'other');
    try {
      if (req.method === 'POST' && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) { res.writeHead(415).end(JSON.stringify({error:'JSON content type required'})); return; }
      let result;
      const preview = pathname.match(/^\/api\/claims\/(0|[1-9]\d{0,19})\/preview$/);
      const search = pathname.match(/^\/api\/claims\/(0|[1-9]\d{0,19})\/search$/);
      const showdown = pathname.match(/^\/api\/claims\/(0|[1-9]\d{0,19})\/showdown$/);
      const llmSearch = pathname.match(/^\/api\/claims\/(0|[1-9]\d{0,19})\/llm-search$/);
      if (req.method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {'Content-Type':'text/event-stream', 'Cache-Control':'no-cache', 'Connection':'keep-alive'});
        let closed = false, timer;
        req.on('close', () => { closed = true; clearTimeout(timer); });
        const poll = async () => {
          try { const ticks = await read(config.recorder, 'ticks'); if (!closed) res.write(`event: ticks\ndata: ${JSON.stringify({source:'real recorder', ticks})}\n\n`); }
          catch (error) { logUpstreamFailure('events', error); if (!closed) res.write('event: error\ndata: {"error":"Testnet read failed"}\n\n'); }
          if (!closed) timer = setTimeout(poll, 30000);
        };
        poll();
        return;
      } else if (req.method === 'POST' && pathname === '/api/draft/challenge') {
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 65536) { res.writeHead(413).end(JSON.stringify({error:'request too large'})); return; } }
        let parsed;
        try { parsed = JSON.parse(body); } catch { res.writeHead(400).end(JSON.stringify({error:'invalid JSON'})); return; }
        if (!parsed?.strategy || typeof parsed.strategy !== 'object') { res.writeHead(400).end(JSON.stringify({error:'invalid strategy'})); return; }
        let ticks;
        let warmupSource = 'Testnet recorder';
        try {
          const saved = await history();
          if (saved.ticks.length >= 20) { ticks = saved.ticks; warmupSource = 'Saved Testnet price history'; }
        } catch { /* Fall back to local index and recorder. */ }
        try {
          const index = JSON.parse(await readFile(process.env.TICK_INDEX_FILE || new URL('../data/ticks.json', import.meta.url), 'utf8'));
          if (index.recorder === config.recorder && Array.isArray(index.ticks) && index.ticks.length >= 20 && (!ticks || Number(index.ticks.at(-1)?.timestamp) > Number(ticks.at(-1)?.timestamp))) {
            ticks = index.ticks;
            warmupSource = 'Indexed Testnet recorder';
          }
        } catch { /* Use the recorder directly when its local index is unavailable. */ }
        try {
          const live = await read(config.recorder, 'ticks');
          if (Array.isArray(live) && live.length >= 20 &&
              (!ticks || Number(live.at(-1)?.timestamp) > Number(ticks.at(-1)?.timestamp))) {
            ticks = live;
            warmupSource = 'Testnet recorder';
          }
        } catch (error) {
          if (!ticks) throw error;
        }
        if (!ticks) throw new Error('Recorder has fewer than 20 ticks and no usable index.');
        try { result = await challengeDraft(parsed.strategy, ticks); }
        catch (error) { res.writeHead(422).end(JSON.stringify({error:error.message})); return; }
        result.warmup_source = warmupSource;
      } else if (req.method === 'POST' && pathname === '/api/compiler') {
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 8192) { res.writeHead(413).end(JSON.stringify({error:'request too large'})); return; } }
        let parsed;
        try { parsed = JSON.parse(body); } catch { res.writeHead(400).end(JSON.stringify({error:'invalid JSON'})); return; }
        if (!parsed || typeof parsed.description !== 'string' || !parsed.description.trim() || parsed.description.length > 4000) { res.writeHead(400).end(JSON.stringify({error:'invalid description'})); return; }
        try { result = await compileDraft(parsed.description); }
        catch (error) {
          const message = error instanceof Error ? error.message : '';
          const cloudMessages = new Set(['Cloud model is busy; please try again shortly', 'Cloud model hourly request limit reached; please try again later', 'Cloud model provider is not supported', 'Cloud model hourly limit must be between 1 and 60', 'OpenRouter API key is required', 'OpenRouter model must be openrouter/free or a :free model', 'OpenRouter free model quota or rate limit reached; try again later', 'OpenRouter returned no content', 'OpenRouter temporarily unavailable; try again later']);
          const safe = cloudMessages.has(message) || isSafeOpenRouterRateLimit(message) || /^OpenRouter request failed \([1-5]\d\d\)$/.test(message) || /^(Ollama |Only Ollama|Engine validator unavailable|Engine rejected draft|Draft too large|Invalid strategy description)/.test(message);
          res.writeHead(502).end(JSON.stringify({error:safe ? message : 'Strategy generation failed. Check the backend logs and Ollama connection.'}));
          return;
        }
      } else if (req.method === 'POST' && showdown) {
        if (BigInt(showdown[1]) > 18446744073709551615n) { res.writeHead(400).end(JSON.stringify({error:'invalid claim ID'})); return; }
        const claim = await read(config.core, 'claim_status', ['--id', showdown[1]]);
        if (!claim) { res.writeHead(404).end(JSON.stringify({error:'claim not found'})); return; }
        if (claim.status !== 'Live' || !/^\d+$/.test(String(claim.expires)) || BigInt(claim.expires) <= BigInt(Math.floor(Date.now() / 1000))) { res.writeHead(409).end(JSON.stringify({error:'claim is not live'})); return; }
        if (showdownActive) { res.writeHead(429).end(JSON.stringify({error:'A showdown is already running; try again shortly'})); return; }
        showdownActive = true;
        res.writeHead(200, {'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-store'});
        let disconnected = false;
        res.on('close', () => { disconnected = true; });
        const emit = event => { if (!res.destroyed) res.write('data: ' + JSON.stringify(event) + '\n\n'); };
        const simulate = path => { if (disconnected) throw new Error('Disconnected'); return read(config.core, 'preview', ['--id', showdown[1], '--path', JSON.stringify(path)]); };
        const run = async (attacker, seed, candidates) => {
          const total = 5;
          emit({attacker,type:'started',completed:0,total});
          try {
            const result = await randomSearch(claim, simulate, {seed,calls:total,candidates,measureTiming:true,onProgress:progress => { if (disconnected) throw new Error('Disconnected'); emit({attacker,type:'progress',...progress}); }});
            emit({attacker,type:result.best ? 'finished' : 'error',completed:total,total,...result,...(!result.best ? {error:'All previews failed; result unknown.'} : {})});
          } catch { emit({attacker,type:'error',completed:0,total,error:'Search failed; result unknown.'}); }
        };
        const candidates = [1, .75, .5, .25, .125].map(fraction => {
          const step = Math.floor(claim.step_cap * fraction);
          return [-step, step, ...Array(Math.max(0, Math.min(8, claim.params.path_len) - 2)).fill(0)];
        });
        const cloud = async () => {
          const attacker = 'cloud', total = 1, started = Date.now();
          emit({attacker,type:'started',completed:0,total});
          let completed = 0, best = null, first_break_call = null, time_to_first_break_ms = null;
          try {
            const result = await attack(claim, async path => {
              if (completed >= total) throw new Error('Cloud preview budget exhausted');
              completed++;
              try {
                const trace = await simulate(path);
                if (!trace || !Number.isInteger(trace.max_drawdown_bps)) throw new Error('Invalid preview response');
                best = {path,drawdown_bps:trace.max_drawdown_bps};
                if (trace.max_drawdown_bps > claim.params.limit_bps) { first_break_call = 1; time_to_first_break_ms = Date.now() - started; }
                emit({attacker,type:'progress',completed,total,best,first_break_call,time_to_first_break_ms});
                return trace;
              } catch (error) { emit({attacker,type:'progress',completed,total,failed_simulations:1}); throw error; }
            });
            if (!best) throw new Error('No successful preview');
            emit({attacker,type:'finished',completed,total,best,first_break_call,time_to_first_break_ms,refutation_found:first_break_call !== null,model_attempts:result.model_attempts});
          } catch { emit({attacker,type:'error',completed,total,error:'Cloud attacker or preview failed; result unknown. Try the structured or random searches.'}); }
        };
        try { await Promise.all([run('random-42',42,[]),run('random-1729',1729,[]),run('random-65537',65537,[]),run('structured',42,candidates),cloud()]); }
        finally { showdownActive = false; if (!res.destroyed) res.end(); }
        return;
      } else if (req.method === 'POST' && llmSearch) {
        if (BigInt(llmSearch[1]) > 18446744073709551615n) { res.writeHead(400).end(JSON.stringify({error:'invalid claim ID'})); return; }
        const claim = await read(config.core, 'claim_status', ['--id', llmSearch[1]]);
        if (!claim) { res.writeHead(404).end(JSON.stringify({error:'claim not found'})); return; }
        if (claim.status !== 'Live' || !/^\d+$/.test(String(claim.expires)) || BigInt(claim.expires) <= BigInt(Math.floor(Date.now() / 1000))) { res.writeHead(409).end(JSON.stringify({error:'claim is not live'})); return; }
        try { result = await attack(claim, path => read(config.core, 'preview', ['--id', llmSearch[1], '--path', JSON.stringify(path)])); }
        catch (error) {
          const message = error instanceof Error ? error.message : '';
          const allowed = new Set(['Model did not return a JSON path', 'Model proposed an invalid path', 'Proposed path too large', 'Invalid preview response', 'OpenRouter returned no content', 'OpenRouter temporarily unavailable; try again later', 'OpenRouter API key is required', 'Cloud model is busy; please try again shortly', 'Cloud model hourly request limit reached; please try again later']);
          const safe = allowed.has(message) || isSafeOpenRouterRateLimit(message) || /^OpenRouter request failed \([1-5]\d\d\)$/.test(message);
          if (!safe) logUpstreamFailure('claim_llm_search', error);
          res.writeHead(502).end(JSON.stringify({error:safe ? message : 'Cloud attacker or Testnet preview failed'}));
          return;
        }
      } else if (req.method === 'POST' && search) {
        if (BigInt(search[1]) > 18446744073709551615n) { res.writeHead(400).end(JSON.stringify({error:'invalid claim ID'})); return; }
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 8192) { res.writeHead(413).end(JSON.stringify({error:'request too large'})); return; } }
        let parsed;
        try { parsed = JSON.parse(body); } catch { res.writeHead(400).end(JSON.stringify({error:'invalid JSON'})); return; }
        if (!parsed || !Number.isInteger(parsed.seed) || parsed.seed < 0 || parsed.seed > 0xffffffff || !Number.isInteger(parsed.calls) || parsed.calls < 1 || parsed.calls > 10) { res.writeHead(400).end(JSON.stringify({error:'invalid search parameters'})); return; }
        const claim = await read(config.core, 'claim_status', ['--id', search[1]]);
        if (!claim) { res.writeHead(404).end(JSON.stringify({error:'claim not found'})); return; }
        if (claim.status !== 'Live') { res.writeHead(409).end(JSON.stringify({error:'claim is not live'})); return; }
        if (!/^\d+$/.test(String(claim.expires)) || BigInt(claim.expires) <= BigInt(Math.floor(Date.now() / 1000))) { res.writeHead(409).end(JSON.stringify({error:'claim is expired or has invalid expiry'})); return; }
        const simulate = path => read(config.core, 'preview', ['--id', search[1], '--path', JSON.stringify(path)]);
        if (parsed.mode === 'structured') {
          const candidates = [1, .75, .5, .25, .125].map(fraction => {
            const step = Math.floor(claim.step_cap * fraction);
            return [-step, step, 0, 0, 0, 0, 0, 0];
          });
          result = await randomSearch(claim, simulate, {...parsed, calls:candidates.length, candidates, measureTiming:true});
        } else result = await randomSearch(claim, simulate, {...parsed, measureTiming:true});
      } else if (req.method === 'POST' && preview) {
        if (BigInt(preview[1]) > 18446744073709551615n) { res.writeHead(400).end(JSON.stringify({error:'invalid claim ID'})); return; }
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 8192) { res.writeHead(413).end(JSON.stringify({error:'request too large'})); return; } }
        let parsed;
        try { parsed = JSON.parse(body); } catch { res.writeHead(400).end(JSON.stringify({error:'invalid JSON'})); return; }
        if (!parsed || !Array.isArray(parsed.path) || parsed.path.length > 24 || parsed.path.some(v => !Number.isInteger(v) || v < -2147483648 || v > 2147483647)) { res.writeHead(400).end(JSON.stringify({error:'invalid path'})); return; }
        result = await read(config.core, 'preview', ['--id', preview[1], '--path', JSON.stringify(parsed.path)]);
      } else if (req.method !== 'GET') { res.writeHead(405).end(JSON.stringify({error:'method not allowed'})); return; }
      else if (pathname === '/api/health') result = {network:'testnet', status:'ok'};
      else if (pathname === '/api/deployment') result = {
        contract:config.core, window:config.window,
      };
      else if (pathname === '/api/ticks') result = {source:'real recorder', ticks:await read(config.recorder, 'ticks')};
      else if (pathname === '/api/history') { const saved = await history(); result = {source:'saved Testnet recorder history', ...saved, report:historyReport(saved)}; }
      else if (pathname === '/api/monitor') { const saved = await history(); result = historyReport(saved); }
      else if (pathname === '/api/hall') {
        const start = url.searchParams.get('start') ?? '0', limit = url.searchParams.get('limit') ?? '20';
        if (!/^(0|[1-9]\d{0,19})$/.test(start) || BigInt(start) > 18446744073709551615n || !/^[1-9]\d?$/.test(limit) || Number(limit) > 50) { res.writeHead(400).end(JSON.stringify({error:'invalid pagination'})); return; }
        const claims = await read(config.core, 'hall_of_breaks', ['--start', start, '--limit', limit]);
        result = {start, scanned:Number(limit), claims:claims.map(([id, claim]) => [id, labelCalibration(id, claim)])};
      } else if (/^\/api\/claims\/(0|[1-9]\d{0,19})$/.test(pathname)) {
        const id = pathname.slice('/api/claims/'.length);
        if (BigInt(id) > 18446744073709551615n) { res.writeHead(400).end(JSON.stringify({error:'invalid claim ID'})); return; }
        result = labelCalibration(id, await read(config.core, 'claim_status', ['--id', id]));
        if (result === null) { res.writeHead(404).end(JSON.stringify({error:'claim not found'})); return; }
      } else { res.writeHead(404).end(JSON.stringify({error:'not found'})); return; }
      res.writeHead(200).end(JSON.stringify(result));
    } catch (error) {
      logUpstreamFailure(route, error);
      res.writeHead(502).end(JSON.stringify({error:'Testnet read failed'}));
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = Number(process.env.PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const host = process.env.HOST || '127.0.0.1';
  createServer().listen(port, host, () => console.log(`Perihelion Testnet API listening on ${host}:${port}`));
}
