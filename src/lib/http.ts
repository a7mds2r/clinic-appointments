/**
 * A browser sends Origin on every cross-site POST. Cookies are already
 * SameSite=Lax, but a same-site form, an embedded page or a future cookie
 * change would slip past that, so state-changing endpoints refuse a request
 * whose Origin is another host. Requests with no Origin (curl, server-to-server,
 * Telegram) are allowed: they carry no ambient browser credentials.
 */
export function isCrossSite(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const originUrl = new URL(origin);
    const target = new URL(request.url);
    return originUrl.host !== target.host;
  } catch {
    return true;
  }
}

export function forbiddenCrossSite(): Response {
  return new Response(JSON.stringify({ error: 'cross_site_request' }), {
    status: 403,
    headers: { 'content-type': 'application/json' },
  });
}
