import { useEffect, useState } from 'react';
import { getSupabaseClient, type InquiryStatus } from '../lib/supabase';

type Inquiry = { id: string; reference_code: string; kind: string; full_name: string; phone: string; destination: string | null; message: string | null; status: InquiryStatus; created_at: string };
type ContentItem = { id: string; slug: string; content: { title?: string; body?: string }; is_published: boolean };

const statuses: InquiryStatus[] = ['new', 'reviewing', 'confirmed', 'closed'];

export default function StaffDashboard() {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [content, setContent] = useState<ContentItem[]>([]);
  const [selected, setSelected] = useState<Inquiry | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) { setError('Staff access is not connected yet.'); setLoading(false); return; }
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) { window.location.href = '/staff/login'; return; }
    const [{ data: inquiryData, error: inquiryError }, { data: contentData, error: contentError }] = await Promise.all([
      supabase.from('inquiries').select('id, reference_code, kind, full_name, phone, destination, message, status, created_at').order('created_at', { ascending: false }).limit(50),
      supabase.from('site_content').select('id, slug, content, is_published').order('slug'),
    ]);
    setLoading(false);
    if (inquiryError || contentError) { console.error('staff data load failed', inquiryError ?? contentError); setError('Some staff data could not be loaded. Check that your account has staff access.'); return; }
    setInquiries((inquiryData ?? []) as Inquiry[]);
    setContent((contentData ?? []) as ContentItem[]);
  };

  useEffect(() => { void load(); }, []);

  const updateStatus = async (id: string, status: InquiryStatus): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error: updateError } = await supabase.from('inquiries').update({ status }).eq('id', id);
    if (updateError) { console.error('inquiry status update failed', updateError); setError('That status could not be saved.'); return; }
    setInquiries((current) => current.map((item) => item.id === id ? { ...item, status } : item));
    setSelected((current) => current?.id === id ? { ...current, status } : current);
  };

  const updateContent = async (item: ContentItem, field: 'title' | 'body', value: string): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const next = { ...item.content, [field]: value };
    const { error: updateError } = await supabase.from('site_content').update({ content: next }).eq('id', item.id);
    if (updateError) { console.error('content update failed', updateError); setError('That content change could not be saved.'); return; }
    setContent((current) => current.map((entry) => entry.id === item.id ? { ...entry, content: next } : entry));
  };

  const togglePublished = async (item: ContentItem): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error: updateError } = await supabase.from('site_content').update({ is_published: !item.is_published }).eq('id', item.id);
    if (updateError) { console.error('content publish update failed', updateError); setError('That publish change could not be saved.'); return; }
    setContent((current) => current.map((entry) => entry.id === item.id ? { ...entry, is_published: !item.is_published } : entry));
  };

  const signOut = async (): Promise<void> => { const supabase = getSupabaseClient(); await supabase?.auth.signOut(); window.location.href = '/staff/login'; };

  if (loading) return <div className="login-wrap"><div className="empty-state">Loading the Maya staff desk…</div></div>;

  return <div className="dashboard-shell"><div className="container dashboard-header"><div style={{ display: 'flex', justifyContent: 'space-between', gap: 18, alignItems: 'start' }}><div><span className="kicker">Maya staff desk</span><h1>Keep every request moving.</h1><p>Review customer enquiries, confirm next steps, and publish approved content.</p></div><button className="button button-outline" type="button" onClick={signOut}>Sign out</button></div></div><div className="container dashboard-grid"><section className="dashboard-card"><h2>Customer requests</h2>{error && <p className="form-error" role="alert">{error}</p>}<div className="inquiry-list">{inquiries.length ? inquiries.map((inquiry) => <button className="inquiry-item" type="button" key={inquiry.id} onClick={() => setSelected(inquiry)}><span style={{ textAlign: 'left' }}><strong>{inquiry.full_name}</strong><small>{inquiry.reference_code} · {inquiry.kind}{inquiry.destination ? ` · ${inquiry.destination}` : ''}</small></span><span className="inquiry-meta">{inquiry.status}</span></button>) : <div className="empty-state">No customer requests yet.</div>}</div>{selected && <div className="reference-card"><strong>{selected.reference_code}</strong><span>{selected.phone}{selected.message ? ` · ${selected.message}` : ''}</span><div style={{ display: 'flex', gap: 8, marginTop: 15, flexWrap: 'wrap' }}>{statuses.map((status) => <button className={`button ${selected.status === status ? 'button-dark' : 'button-outline'}`} style={{ padding: '8px 10px', fontSize: 10 }} type="button" key={status} onClick={() => void updateStatus(selected.id, status)}>{status}</button>)}</div></div>}</section><section className="dashboard-card"><h2>Content publishing</h2><p className="section-lead" style={{ fontSize: 13 }}>Edit approved copy here, then publish it when Maya is ready. Public pages can be wired to these entries as content is approved.</p><div className="inquiry-list">{content.length ? content.map((item) => <div className="rule-card" key={item.id}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}><h3>{item.slug}</h3><button className={`button ${item.is_published ? 'button-red' : 'button-outline'}`} style={{ padding: '7px 9px', fontSize: 9 }} type="button" onClick={() => void togglePublished(item)}>{item.is_published ? 'Published' : 'Draft'}</button></div><input className="input-control" style={{ marginTop: 14 }} value={item.content.title ?? ''} onChange={(event) => void updateContent(item, 'title', event.target.value)} aria-label={`${item.slug} title`} /><textarea className="input-control" style={{ marginTop: 8, minHeight: 80 }} value={item.content.body ?? ''} onChange={(event) => void updateContent(item, 'body', event.target.value)} aria-label={`${item.slug} body`} /></div>) : <div className="empty-state">No editable content has been seeded yet.</div>}</div></section></div></div>;
}
