const recorder = 'CCFLMKHYV7EVT7Q5FUCOHOTQQ4W6PZP37PZURQ54HYU6KA6SRPYGTS2S';
const urls = ['a','b'].map(slot => `https://github.com/nerain-prakas/Perihelion/releases/download/tick-state/ticks-${slot}.json`);

export async function checkKeeper(fetchImpl = fetch, now = Math.floor(Date.now()/1000)) {
  const results = await Promise.allSettled(urls.map(async url => {
    const response = await fetchImpl(url, {signal:AbortSignal.timeout(10000), headers:{'Cache-Control':'no-cache'}});
    if (!response.ok) throw new Error('snapshot unavailable');
    const snapshot = await response.json();
    if (snapshot.recorder !== recorder || !Array.isArray(snapshot.ticks) || !snapshot.ticks.length || snapshot.ticks.length > 2000) throw new Error('invalid snapshot');
    const latest = snapshot.ticks.at(-1);
    if (!Number.isSafeInteger(latest.timestamp) || !/^\d+$/.test(String(latest.price)) || BigInt(latest.price) <= 0n) throw new Error('invalid latest tick');
    return latest.timestamp;
  }));
  const timestamps = results.filter(result => result.status === 'fulfilled').map(result => result.value);
  const latest = timestamps.length ? Math.max(...timestamps) : null;
  const ageSeconds = latest === null ? null : now - latest;
  const healthy = ageSeconds !== null && ageSeconds >= -60 && ageSeconds <= 900;
  return {healthy, latest, ageSeconds, snapshotsAvailable:timestamps.length};
}

export default {
  async fetch(request) {
    if (new URL(request.url).pathname !== '/health') return new Response('Not found', {status:404});
    const report = await checkKeeper();
    return Response.json(report, {status:report.healthy ? 200 : 503, headers:{'Cache-Control':'no-store'}});
  },
};
