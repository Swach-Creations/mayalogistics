// Keep the staff cookie on the frontend's domain.
export async function onRequest({request,env}) {
  if (!env.API_ORIGIN) return Response.json({error:'Service unavailable. Please contact Maya on WhatsApp.'},{status:503});
  const incoming = new URL(request.url);
  const target = new URL(env.API_ORIGIN);
  target.pathname = incoming.pathname;
  target.search = incoming.search;
  return fetch(new Request(target,request),{redirect:'manual'});
}
