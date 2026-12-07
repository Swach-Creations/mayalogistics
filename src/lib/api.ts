export type InquiryKind = 'quote' | 'pickup' | 'contact';
export async function api<T>(path: string, method='GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/'+path,{
    method, credentials:'same-origin',
    headers: body === undefined ? {} : {'Content-Type':'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if(response.status===401 && path.startsWith('staff/') && path!=='staff/login') {
    window.location.assign('/staff/login');
  }
  const data = await response.json().catch(()=>null);
  if(!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(data?.error || (response.status===401?'Check your staff sign-in details.':'Service unavailable. Please try again or contact Maya on WhatsApp.'));
  }
  return data as T;
}
