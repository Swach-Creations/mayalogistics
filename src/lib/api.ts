export type InquiryKind = 'quote' | 'pickup' | 'contact';

function fallbackErrorMessage(status: number, path: string): string {
  if (status === 401) {
    return path === 'staff/login'
      ? 'Incorrect email or password.'
      : 'Your staff session has expired. Please sign in again.';
  }
  if (status === 403) return 'This request was blocked (HTTP 403). Please refresh the page and try again.';
  if (status === 404) return 'The requested item was not found.';
  if (status === 413) return 'Uploaded file is too large.';
  if (status === 415) return 'Unsupported request format.';
  if (status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (status >= 500) return 'Server error. Please try again or contact Maya on WhatsApp.';
  return 'Request could not be completed. Please try again.';
}

export async function api<T>(path: string, method='GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/'+path,{
    method, credentials:'same-origin',
    headers: body === undefined ? {} : {'Content-Type':'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if(response.status===401 && path.startsWith('staff/') && path!=='staff/login') {
    window.location.assign('/staff/login');
  }
  const isJson = Boolean(response.headers.get('content-type')?.includes('application/json'));
  const data = isJson ? await response.json().catch(()=>null) : null;
  if(!response.ok || !isJson) {
    const baseMessage = (typeof data?.error === 'string' && data.error.trim())
      ? data.error.trim()
      : fallbackErrorMessage(response.status, path);
    const traceId = typeof data?.requestId === 'string' && data.requestId
      ? data.requestId.slice(0, 8)
      : '';
    throw new Error(response.status >= 500 && traceId ? `${baseMessage} (Ref: ${traceId})` : baseMessage);
  }
  return data as T;
}
