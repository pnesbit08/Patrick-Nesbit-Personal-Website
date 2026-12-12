/**
 * Whoop OAuth + API proxy for FitTrack (Cloudflare Worker).
 * Keeps your Whoop client secret server-side and adds CORS so the static app can call the Whoop API.
 *
 * Environment variables (Worker → Settings → Variables):
 *   WHOOP_CLIENT_ID      – from developer.whoop.com
 *   WHOOP_CLIENT_SECRET  – from developer.whoop.com (add as a Secret)
 *   ALLOWED_ORIGIN       – where FitTrack is hosted, e.g. https://yourname.github.io
 * Whoop app Redirect URL:  https://<your-worker>.workers.dev/callback
 */
const WHOOP = 'https://api.prod.whoop.com';
const SCOPES = 'offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const redirectUri = url.origin + '/callback';

    if (url.pathname === '/login') {
      const ret = url.searchParams.get('return') || env.ALLOWED_ORIGIN;
      if (!ret.startsWith(env.ALLOWED_ORIGIN)) return new Response('Bad return URL', { status: 400 });
      const state = crypto.randomUUID().replace(/-/g, '');
      const auth = new URL(WHOOP + '/oauth/oauth2/auth');
      auth.search = new URLSearchParams({ response_type: 'code', client_id: env.WHOOP_CLIENT_ID, redirect_uri: redirectUri, scope: SCOPES, state }).toString();
      return new Response(null, {
        status: 302,
        headers: {
          Location: auth.toString(),
          'Set-Cookie': `wh=${state}|${encodeURIComponent(ret)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
        }
      });
    }

    if (url.pathname === '/callback') {
      const cookie = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)wh=([^;]+)/);
      const [state, ret] = cookie ? cookie[1].split('|') : [];
      if (!state || state !== url.searchParams.get('state')) return new Response('State mismatch — try connecting again.', { status: 400 });
      const tok = await token(env, { grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: redirectUri });
      if (!tok.access_token) return new Response('Whoop login failed: ' + JSON.stringify(tok), { status: 400 });
      const frag = new URLSearchParams({ whoop_access: tok.access_token, whoop_refresh: tok.refresh_token || '', whoop_expires_in: String(tok.expires_in || 3600) });
      return new Response(null, { status: 302, headers: { Location: decodeURIComponent(ret) + '#' + frag, 'Set-Cookie': 'wh=; Path=/; Max-Age=0' } });
    }

    if (url.pathname === '/refresh' && req.method === 'POST') {
      const { refresh_token } = await req.json();
      const tok = await token(env, { grant_type: 'refresh_token', refresh_token, scope: 'offline' });
      return Response.json(tok, { status: tok.access_token ? 200 : 401, headers: cors });
    }

    if (url.pathname.startsWith('/api/developer/')) {
      const r = await fetch(WHOOP + url.pathname.slice(4) + url.search, { headers: { Authorization: req.headers.get('Authorization') || '' } });
      return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    return new Response('FitTrack Whoop proxy is running.', { headers: cors });
  }
};

async function token(env, params) {
  const r = await fetch(WHOOP + '/oauth/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: env.WHOOP_CLIENT_ID, client_secret: env.WHOOP_CLIENT_SECRET })
  });
  return r.json();
}
