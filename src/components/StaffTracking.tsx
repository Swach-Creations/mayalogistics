import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import options from '../../api/tracking-options.json';
import DriverLink, { type DriverGrant } from './DriverLink';
import TrackingHistory, { type TrackingEvent } from './TrackingHistory';

type Shipment = {
  tracking_number: string;
  courier: string | null;
  public_status: string;
  revision: number;
  driver_link_expires_at: string | null;
  is_visible: boolean;
  events: TrackingEvent[];
};

type Mode = 'create' | 'find';
const shipmentPath = (number: string) => 'staff/shipments/' + encodeURIComponent(number.trim().toUpperCase());

export default function StaffTracking() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [number, setNumber] = useState('');
  const [record, setRecord] = useState<Shipment | null>(null);
  const [editing, setEditing] = useState(false);
  const [courier, setCourier] = useState('');
  const [status, setStatus] = useState('');
  const [location, setLocation] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const pending = useRef(false);
  const numberInput = useRef<HTMLInputElement>(null);
  const statusInput = useRef<HTMLSelectElement>(null);
  const courierInput = useRef<HTMLSelectElement>(null);
  const updateButton = useRef<HTMLButtonElement>(null);

  useEffect(() => { numberInput.current?.focus(); }, [mode]);
  useEffect(() => {
    if (editing) (record?.courier ? statusInput : courierInput).current?.focus();
  }, [editing, record?.courier]);
  useEffect(() => {
    if (record) updateButton.current?.focus();
  }, [record]);

  function show(next: Mode) {
    if (mode === next) {
      numberInput.current?.focus();
      return;
    }
    setMode(next);
    setNumber('');
    setRecord(null);
    setEditing(false);
    setCourier('');
    setStatus('');
    setLocation('');
    setNotice('');
    setError('');
  }

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !number.trim()) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    setError('');
    setRecord(null);
    setEditing(false);
    try {
      const result = await api<Shipment | null>(shipmentPath(number));
      setRecord(result);
      setCourier(result?.courier ?? '');
      setStatus('');
      setLocation('');
      if (!result) setError('No shipment found. Check the tracking number or use Create Shipment to add it.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Lookup failed.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const creating = mode === 'create';
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = creating ? number : record?.tracking_number;
    const revision = creating ? null : record?.revision;
    if (pending.current || !target?.trim() || revision === undefined || (!creating && !editing)) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await api<Shipment>(shipmentPath(target), 'PUT', { courier, status, location, revision });
      setRecord(result);
      setNumber(result.tracking_number);
      setMode('find');
      setEditing(false);
      setStatus('');
      setLocation('');
      setNotice(result.is_visible ? 'Update published to customer tracking.' : 'Update saved to this hidden shipment.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Update failed.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const trackingNumber = <label className="form-field">Courier tracking number
    <input ref={numberInput} className="input-control" required maxLength={100} value={number}
      autoComplete="off" onChange={event => {
        setNumber(event.target.value);
        setRecord(null);
        setEditing(false);
        setNotice('');
        setError('');
      }} />
  </label>;

  return <>
    <div className="staff-actions">
      <button type="button" className="button button-red" disabled={busy} onClick={() => show('create')}
        aria-expanded={creating} aria-controls="create-shipment-panel">Create Shipment</button>
      <button type="button" className="button button-outline staff-find-action" disabled={busy} onClick={() => show('find')}
        aria-expanded={mode === 'find'} aria-controls="find-shipment-panel">Find Shipment</button>
    </div>
    <div id="create-shipment-panel" hidden={!creating}>
      {creating && <section className="dashboard-card shipment-workspace">
        <h2>Create a shipment</h2>
        {editor()}
      </section>}
    </div>
    <div id="find-shipment-panel" hidden={mode !== 'find'}>
      {mode === 'find' && <section className="dashboard-card shipment-workspace">
        <h2>Find a shipment</h2>
        <form onSubmit={lookup}>
          <fieldset className="staff-lookup" disabled={busy}>
            {trackingNumber}
            <button className="button button-outline" disabled={!number.trim()}>
              {busy && !editing ? 'Searching…' : 'Search'}
            </button>
          </fieldset>
        </form>
        {!editing && error && <p className="form-error" role="alert">{error}</p>}
        {record && <article className="staff-shipment">
          <div className="staff-shipment-header">
            <div>
              <h3>Shipment {record.tracking_number}</h3>
              <p className="tracking-muted">{record.courier && `${record.courier} · `}<strong>{record.public_status}</strong>
                {!record.is_visible && ' · Hidden from customer tracking'}</p>
            </div>
            {!editing && <button ref={updateButton} className="button button-outline" type="button" onClick={() => {
              setError('');
              setEditing(true);
            }}>{notice ? 'Add another update' : 'Add a tracking update'}</button>}
          </div>
          <div role="status" className={notice ? 'form-status' : undefined}>{notice}</div>
          {editing && editor()}
          <TrackingHistory events={record.events ?? []} />
          {record.courier === options.localCourier && record.is_visible &&
            !['Delivered', 'Returned'].includes(record.public_status) && (
              <DriverLink key={record.tracking_number} initialExpiry={record.driver_link_expires_at}
                create={() => api<DriverGrant>(shipmentPath(record.tracking_number) + '/driver-link', 'POST', {})}
                revoke={() => api(shipmentPath(record.tracking_number) + '/driver-link', 'DELETE', {})} />
            )}
        </article>}
      </section>}
    </div>
  </>;

  function editor() {
    return <form className="shipment-editor" onSubmit={save}>
      {!creating && <h4>Add a tracking update</h4>}
      <fieldset className="staff-fields" disabled={busy}>
        {creating && trackingNumber}
        <div className="form-field">
          <label htmlFor="staff-courier">Courier</label>
          <select id="staff-courier" ref={courierInput} required className="form-select" value={courier} disabled={Boolean(record?.courier)}
            onChange={event => setCourier(event.target.value)}>
            <option value="">Choose courier</option>
            <option>{options.localCourier}</option>
            {Object.keys(options.couriers).map(name => <option key={name}>{name}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="staff-shipment-status">Shipment status</label>
          <select id="staff-shipment-status" ref={statusInput} required className="form-select" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="">Choose status</option>
            {options.statuses.map(name => <option key={name}>{name}</option>)}
          </select>
        </div>
        <label className="form-field">City or facility (optional, visible to customers)
          <input className="input-control" maxLength={120} value={location} onChange={event => setLocation(event.target.value)} />
        </label>
      </fieldset>
      <div className="shipment-editor-actions">
        <button className="button button-red" disabled={busy}>
          {busy ? (creating ? 'Creating…' : 'Publishing…') : creating ? 'Create shipment' : record?.is_visible === false ? 'Save update' : 'Publish update'}
        </button>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </form>;
  }
}
