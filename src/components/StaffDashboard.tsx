import { useEffect, useState, type FormEvent } from 'react';
import StaffTracking from './StaffTracking';
import StaffOffers from './StaffOffers';
import MediaUploadControl from './MediaUploadControl';
import { api } from '../lib/api';

type RequestRow = Record<string,string|string[]|null> & {id:string; reference_code:string; status:string; tracking_numbers?:string[]};
type Entry = {slug:Section; content:Record<string,string>; is_published:boolean};
const sections = {
  services: 'Services', faqs: 'FAQs', gallery: 'Gallery', careers: 'Careers',
  destinations: 'Destinations', contact_details: 'Contact details', home_intro: 'Home intro',
};
type Section = keyof typeof sections;
const statuses=['new','reviewing','confirmed','closed'];
const labels:Record<string,string>={full_name:'Customer',phone:'Phone',email:'Email',kind:'Request type',shipment_type:'Shipment type',
  origin:'Origin',destination:'Destination',pickup_address:'Pickup address',pickup_pincode:'Pickup PIN',contents:'Contents',
  approximate_weight:'Approximate weight',dimensions:'Dimensions',message:'Message',email_confirmation:'Confirmation email'};
const describe=(error:unknown)=>error instanceof Error?error.message:'Unable to complete this action.';

function Editor({entry,onSave}:{entry:Entry;onSave:(entry:Entry)=>Promise<void>}) {
  const [values,setValues]=useState(entry.content);
  const [published,setPublished]=useState(entry.is_published);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const keys=entry.slug==='contact_details'?['phone','email','address','whatsapp']:['title','body',...(entry.slug==='gallery'?['photo']:[])];
  async function save(event:FormEvent) {
    event.preventDefault(); setBusy(true); setNotice('');
    try {await onSave({...entry,content:values,is_published:published});setNotice(published?'Published':'Saved as draft');}
    catch(error){setNotice(describe(error));} finally{setBusy(false);}
  }
  return <details className="staff-content-editor"><summary>{sections[entry.slug]}</summary><form onSubmit={save}>
    {keys.map(key=>key==='photo' && entry.slug==='gallery' ? (
      <MediaUploadControl
        key={key}
        kind="image"
        value={values.photo||''}
        onChange={url=>setValues({...values,photo:url})}
        label="Gallery image"
        urlPlaceholder="https://example.com/gallery-photo.webp"
      />
    ) : <label className="form-field" key={key}>{key === 'whatsapp' ? 'WhatsApp' : key[0].toUpperCase() + key.slice(1)}
      <textarea className="input-control" value={values[key]||''} onChange={e=>setValues({...values,[key]:e.target.value})}/></label>)}
    <label className="staff-publish-toggle"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/> Show on website</label>
    <div><button className="button button-dark" disabled={busy}>Save changes</button></div><small role="status">{notice}</small>
  </form></details>;
}
export default function StaffDashboard() {
  const [requests,setRequests]=useState<RequestRow[]>([]);
  const [entries,setEntries]=useState<Entry[]>([]);
  const [selected,setSelected]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  async function load() {
    const [rows,content]=await Promise.all([api<RequestRow[]>('staff/requests'),api<Entry[]>('staff/content')]);
    setRequests(rows);
    setEntries((Object.keys(sections) as Section[]).map(slug=>content.find(e=>e.slug===slug)??{slug,content:{},is_published:false}));
  }
  useEffect(()=>{load().catch(e=>setError(describe(e))).finally(()=>setBusy(false));},[]);
  const current=requests.find(row=>row.id===selected);
  async function status(value:string) {
    setBusy(true);setError('');
    try {await api('staff/requests/'+selected,'PATCH',{status:value});await load();}
    catch(e){setError(describe(e));} finally{setBusy(false);}
  }
  async function logout() {
    try {await api('staff/logout','POST',{});location.assign('/staff/login');}
    catch(e){setError(describe(e));}
  }
  return <main className="dashboard-shell">
    <div className="container staff-container">
      <header className="dashboard-header">
        <h1>Maya staff desk</h1>
        <button className="staff-signout" onClick={logout}>Sign out</button>
      </header>
      <StaffTracking />
      <StaffOffers />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dashboard-grid">
        <section className="dashboard-card">
          <h2>Customer requests</h2>
          {busy && <p className="tracking-muted" role="status">Loading…</p>}
          {!busy && !error && !requests.length && <p className="tracking-muted">No enquiries yet.</p>}
          {!!requests.length && <div className="inquiry-list">
            {requests.map(row => <button className="inquiry-item" key={row.id} aria-pressed={row.id === selected}
              onClick={() => setSelected(row.id)}>
              <strong>{row.full_name}</strong>
              <span>{row.reference_code} · {row.kind} · {row.status}</span>
            </button>)}
          </div>}
          {current && <article className="reference-card">
            <h3>{current.reference_code}</h3>
            {!!current.tracking_numbers?.length && <ul aria-label="Linked shipments">
              {current.tracking_numbers.map(number => (
                <li key={number}><a className="staff-signout" href={'/track/?number=' + encodeURIComponent(number)}>{number}</a></li>
              ))}
            </ul>}
            <dl className="staff-request-details">
              {Object.entries(labels).filter(([key]) => current[key]).map(([key, label]) =>
                <div key={key}><dt>{label}</dt><dd>{current[key]}</dd></div>)}
            </dl>
            <label className="form-field">Request status
              <select className="form-select" value={current.status} disabled={busy} onChange={e => status(e.target.value)}>
                {statuses.map(s => <option key={s}>{s}</option>)}
              </select>
            </label>
          </article>}
        </section>
        <section className="dashboard-card">
          <h2>Website content</h2>
          <div className="staff-content-list">
            {entries.map(entry => <Editor key={entry.slug} entry={entry}
              onSave={async value => { await api('staff/content/' + entry.slug, 'PUT', value); }} />)}
          </div>
        </section>
      </div>
    </div>
  </main>;
}
