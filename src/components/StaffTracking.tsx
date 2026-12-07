import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import options from '../../api/tracking-options.json';

type Shipment = {
  tracking_number: string;
  courier: string | null;
  public_status: string;
  revision: number;
  is_visible: boolean;
};

export default function StaffTracking() {
  const [number,setNumber] = useState('');
  const [record,setRecord] = useState<Shipment | null | undefined>(undefined);
  const [courier,setCourier] = useState('');
  const [status,setStatus] = useState('');
  const [location,setLocation] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const path = 'staff/shipments/' + encodeURIComponent(number.trim().toUpperCase());

  async function lookup(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setRecord(undefined);
    try {
      const result = await api<Shipment | null>(path);
      setRecord(result);
      setCourier(result?.courier || '');
      setStatus('');
      setLocation('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Lookup failed.'); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const result = await api<Shipment>(path,'PUT',{courier,status,location,revision:record?.revision ?? null});
      setRecord(result);
      setStatus('');
      setLocation('');
      setMessage(result.is_visible ? 'Update published to customer tracking.' : 'Update saved to this hidden shipment.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Update failed.'); }
    finally { setBusy(false); }
  }

  return <section className="dashboard-card">
    <h2>Shipment tracking</h2>
    <form onSubmit={lookup}>
      <label className="form-field">Courier tracking number
        <input required maxLength={100} className="input-control" value={number} disabled={busy}
          onChange={e=>{setNumber(e.target.value);setRecord(undefined);setMessage('');}} />
      </label>
      <button className="button button-outline" disabled={busy || !number.trim()}>Find shipment</button>
    </form>
    {record !== undefined && <form onSubmit={save}>
      <h3>{record ? 'Add a tracking update' : 'Create shipment'}</h3>
      {record && <p>Current status: {record.public_status}</p>}
      <label className="form-field">Courier
        <select required className="form-select" value={courier} disabled={busy || Boolean(record?.courier)} onChange={e=>setCourier(e.target.value)}>
          <option value="">Choose courier</option>{Object.keys(options.couriers).map(c=><option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="form-field">Shipment status
        <select required className="form-select" value={status} disabled={busy} onChange={e=>setStatus(e.target.value)}>
          <option value="">Choose status</option>{options.statuses.map(s=><option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="form-field">City or facility (optional, visible to customers)
        <input className="input-control" maxLength={120} value={location} disabled={busy} onChange={e=>setLocation(e.target.value)}/>
      </label>
      <button className="button button-red" disabled={busy}>{record?.is_visible === false ? 'Save update' : 'Publish update'}</button>
    </form>}
    <p role="status">{message}</p>
  </section>;
}
