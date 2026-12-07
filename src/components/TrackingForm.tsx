import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';

import options from '../../api/tracking-options.json';

type TrackingEvent = { title: string; location?: string; happened_at?: string };
type Shipment = { courier?: keyof typeof options.couriers; tracking_number: string; public_status: string; last_updated: string; events: TrackingEvent[] };

type TrackingFormProps = { initialNumber?: string };

export default function TrackingForm({ initialNumber = '' }: TrackingFormProps) {
  const [number, setNumber] = useState(initialNumber);
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const lookup = async (value: string): Promise<void> => {
    setShipment(null);
    setMessage('');
    if (!value.trim()) { setMessage('Enter a tracking number.'); return; }
    setBusy(true);
    try {
      setShipment(await api<Shipment>('tracking/' + encodeURIComponent(value.trim())));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Tracking is unavailable.');
    } finally { setBusy(false); }
  };
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('number');
    if (value) { setNumber(value); void lookup(value); }
  }, []);
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void lookup(number);
  };

  return (
    <div>
      <form className="tracking-form" onSubmit={handleSubmit}>
        <input className="input-control" aria-label="Tracking number" value={number} onChange={(event) => setNumber(event.target.value)} placeholder="Enter your tracking number" />
        <button className="button button-red" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Track shipment →'}</button>
      </form>
      {message && <p className="form-error" role="alert">{message}</p>}
      {shipment && <div className="track-result">
        <div className="track-status"><div><span className="kicker" style={{ color: '#ff9ba5' }}>Shipment {shipment.tracking_number}</span><h3>{shipment.public_status}</h3></div><span className="status-pill">{shipment.courier ?? 'Shipment update'}</span></div>
        <div className="timeline">
          {shipment.events.length ? shipment.events.map((item, index) => <div className="timeline-item" key={`${item.title}-${index}`}><span className="timeline-dot" /><div><strong>{item.title}</strong><span>{item.location ?? 'Maya Logistics network'}{item.happened_at ? ` · ${new Date(item.happened_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</span></div></div>) : <p className="empty-state">Your shipment is in our system. Maya staff will post further updates here.</p>}
        </div>
        {shipment.courier && options.couriers[shipment.courier] && <p><a className="button button-outline" href={options.couriers[shipment.courier]} target="_blank" rel="noreferrer">Open {shipment.courier} tracking ↗</a></p>}
        <p className="form-footnote">Last updated {new Date(shipment.last_updated).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.</p>
      </div>}
    </div>
  );
}
