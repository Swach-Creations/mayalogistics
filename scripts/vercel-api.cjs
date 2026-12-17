const backend = 'https://mayalogistics-production.up.railway.app';
const railwayOrigin = 'https://mayalogistics.pages.dev';
function endWith(res, status) {
  res.statusCode = status;
  res.end();
}

const writeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const responseHeaders = ['content-type', 'retry-after', 'ratelimit', 'ratelimit-policy'];

module.exports = async function proxy(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const incoming = new URL(req.url, railwayOrigin);
  const rewritten = incoming.searchParams.get('__maya_path');
  const path = incoming.pathname === '/api/proxy' || incoming.pathname === '/maya-api'
    ? '/api/' + (rewritten ?? '')
    : incoming.pathname;
  if (!path.startsWith('/api/') || path === '/api/' || new URL(path, backend).pathname !== path) {
    return endWith(res, 404);
  }
  incoming.searchParams.delete('__maya_path');

  const method = req.method;
  const writes = writeMethods.has(method);
  if (!writes && method !== 'GET' && method !== 'HEAD') {
    return endWith(res, 405);
  }
  const headers = new Headers();
  for (const name of ['content-type', 'x-maya-carrier-token']) {
    if (typeof req.headers[name] === 'string') headers.set(name, req.headers[name]);
  }
  const staffCookie = req.headers.cookie?.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith('maya_session='));
  if (path.startsWith('/api/staff/') && staffCookie) headers.set('Cookie', staffCookie);
  if (writes && path !== '/api/carrier/delhivery') {
    const expected = 'https://' + req.headers.host;
    const allowed = [process.env.MAYA_VERCEL_ORIGIN, process.env.VERCEL_PROJECT_PRODUCTION_URL &&
      'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL && 'https://' + process.env.VERCEL_URL];
    if (!allowed.includes(expected) || req.headers.origin !== expected) {
      return endWith(res, 403);
    }
    headers.set('Origin', railwayOrigin);
  }
  try {
    let body;
    if (writes) {
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 40 * 1024) return endWith(res, 413);
        chunks.push(chunk);
      }
      if (chunks.length) body = Buffer.concat(chunks);
    }
    const target = new URL(path, backend);
    target.search = incoming.search;
    const result = await fetch(target, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    res.statusCode = result.status;
    for (const name of responseHeaders) {
      if (result.headers.has(name)) res.setHeader(name, result.headers.get(name));
    }
    const cookies = result.headers.getSetCookie();
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    return res.end(result.body ? Buffer.from(await result.arrayBuffer()) : undefined);
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'Maya Logistics is temporarily unavailable. Please try again.' }));
  }
};
