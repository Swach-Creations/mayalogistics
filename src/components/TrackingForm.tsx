import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import TrackingHistory, { TrackingTime, type TrackingEvent } from './TrackingHistory';

import options from '../../api/tracking-options.json';

type Shipment = { courier?: keyof typeof options.couriers | typeof options.localCourier; tracking_number: string; public_status: string; last_updated: string; events: TrackingEvent[] };

const milestones = ['Booked', 'Picked up', 'In transit', 'Out for delivery', 'Delivered'];
const exceptions = new Set(['Delayed', 'Returned']);

export function ShipmentProgress({ shipment }: { shipment: Shipment }) {
  const isException = exceptions.has(shipment.public_status);
  const stage = isException
    ? milestones.indexOf(shipment.events.slice().reverse().find(event => milestones.includes(event.title))?.title ?? '')
    : milestones.indexOf(shipment.public_status);

  if (stage < 0) return null;
  return <div className="shipment-progress">
    {isException && <p className="tracking-muted">Last confirmed stage: <strong>{milestones[stage]}</strong></p>}
    <ol className="shipment-milestones" aria-label={isException ? 'Progress before exception' : 'Shipment progress'}>
      {milestones.map((label, index) => {
        const state = index < stage || (isException && index === stage) ? 'completed' : index === stage ? 'current' : 'upcoming';
        return <li key={label} className={state} aria-current={state === 'current' ? 'step' : undefined}>
          <span className="milestone-marker" aria-hidden="true">{state === 'completed' ? '✓' : ''}</span>
          <span className="milestone-label">{label}<span className="sr-only"> ({state})</span></span>
        </li>;
      })}
    </ol>
  </div>;
}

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
    <div className="public-tracking">
      <form className="tracking-form" onSubmit={handleSubmit}>
        <input className="input-control" aria-label="Tracking number" maxLength={100} value={number} onChange={(event) => setNumber(event.target.value)} placeholder="Enter your tracking number" />
        <button className="button button-red" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Track shipment →'}</button>
      </form>
      {message && <p className="form-error" role="alert">{message}</p>}
      {shipment && <section className="track-result" aria-labelledby="shipment-status">
        <header className="track-status">
          <h2 id="shipment-status">{shipment.public_status}</h2>
          <ul className="shipment-meta">
            <li>Tracking number <strong>{shipment.tracking_number}</strong></li>
            {shipment.courier && <li>Courier <strong>{shipment.courier}</strong></li>}
            {shipment.last_updated && <li>Last updated <TrackingTime value={shipment.last_updated} /></li>}
          </ul>
        </header>
        <ShipmentProgress shipment={shipment} />
        <TrackingHistory events={shipment.events} />
        {shipment.courier && shipment.courier !== options.localCourier && Object.hasOwn(options.couriers, shipment.courier) &&
          <a className="button button-outline courier-tracking-link" href={options.couriers[shipment.courier]}
            target="_blank" rel="noreferrer">Open {shipment.courier} tracking ↗</a>}
      </section>}
    </div>
  );
}
