// Keep the staff cookie on the frontend's domain.
export async function onRequest({request,env}) {
  if (!env.API_ORIGIN) {
    return Response.json(
      { error: 'API service is not configured. Please contact Maya on WhatsApp.', code: 'API_NOT_CONFIGURED' },
      { status: 503 },
    );
  }
  const incoming = new URL(request.url);
  const target = new URL(env.API_ORIGIN);
  target.pathname = incoming.pathname;
  target.search = incoming.search;
  try {
    const proxied = new Request(target, request);
    return await fetch(proxied, { redirect: 'manual' });
  } catch {
    return Response.json(
      { error: 'Unable to reach the Maya Logistics API right now. Please try again.', code: 'API_UNREACHABLE' },
      { status: 502 },
    );
  }
}
