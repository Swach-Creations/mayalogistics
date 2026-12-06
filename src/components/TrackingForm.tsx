import { useState, type FormEvent } from 'react';
import { getSupabaseClient } from '../lib/supabase';

type TrackingEvent = { title: string; location?: string; happened_at?: string };
type Shipment = { tracking_number: string; public_status: string; last_updated: string; events: TrackingEvent[] };

type TrackingFormProps = { initialNumber?: string };

export default function TrackingForm({ initialNumber = '' }: TrackingFormProps) {
  const [number, setNumber] = useState(initialNumber);
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setShipment(null);
    setMessage('');
    const normalized = number.trim().toUpperCase();
    if (!normalized) {
      setMessage('Enter a tracking number to begin.');
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setMessage('Live tracking is not connected yet. Please use WhatsApp for help with your shipment.');
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.from('shipments').select('tracking_number, public_status, last_updated, events').eq('tracking_number', normalized).maybeSingle();
    setBusy(false);
    if (error) {
      console.error('tracking lookup failed', error);
      setMessage('Tracking is temporarily unavailable. Please try WhatsApp and our team will help.');
      return;
    }
    if (!data) {
      setMessage('We could not find that tracking number. Check the number and try again, or contact Maya for help.');
      return;
    }
    setShipment({ tracking_number: String(data.tracking_number), public_status: String(data.public_status), last_updated: String(data.last_updated), events: Array.isArray(data.events) ? data.events as TrackingEvent[] : [] });
  };

  return (
    <div>
      <form className="tracking-form" onSubmit={handleSubmit}>
        <input className="input-control" aria-label="Tracking number" value={number} onChange={(event) => setNumber(event.target.value)} placeholder="Enter your tracking number" />
        <button className="button button-red" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Track shipment →'}</button>
      </form>
      {message && <p className="form-error" role="alert">{message}</p>}
      {shipment && <div className="track-result">
        <div className="track-status"><div><span className="kicker" style={{ color: '#ff9ba5' }}>Shipment {shipment.tracking_number}</span><h3>{shipment.public_status}</h3></div><span className="status-pill">Live update</span></div>
        <div className="timeline">
          {shipment.events.length ? shipment.events.map((item, index) => <div className="timeline-item" key={`${item.title}-${index}`}><span className="timeline-dot" /><div><strong>{item.title}</strong><span>{item.location ?? 'Maya Logistics network'}{item.happened_at ? ` · ${new Date(item.happened_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</span></div></div>) : <p className="empty-state">Your shipment is in our system. Detailed events will appear when Maya’s approved tracking source is connected.</p>}
        </div>
        <p className="form-footnote">Last updated {new Date(shipment.last_updated).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.</p>
      </div>}
    </div>
  );
}
