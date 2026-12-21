const DISPATCH_URL = 'https://api.github.com/repos/nerain-prakas/Perihelion/actions/workflows/automatic-keeper.yml/dispatches';

export async function dispatchKeeper(token, fetchImpl = fetch) {
  if (!token) throw new Error('GITHUB_ACTIONS_TOKEN is not configured');
  const response = await fetchImpl(DISPATCH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'perihelion-keeper-scheduler',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({ref:'main'}),
  });
  if (!response.ok) throw new Error(`GitHub workflow dispatch failed (HTTP ${response.status})`);
  console.log('Keeper workflow dispatch accepted');
}

export default {
  async scheduled(_controller, env) {
    await dispatchKeeper(env.GITHUB_ACTIONS_TOKEN);
  },
};
