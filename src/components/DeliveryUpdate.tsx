import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import tracking from '../../api/tracking-options.json';

export type DriverShipment = { tracking_number: string; public_status: string };
type DriverAction = keyof typeof tracking.driverTransitions;
const available = Object.entries(tracking.driverTransitions) as [DriverAction, string[]][];

export default function DeliveryUpdate({ demoUpdate }: {
  demoUpdate?: (status: DriverAction) => Promise<DriverShipment>;
}) {
  const [token, setToken] = useState('');
  const [shipment, setShipment] = useState<DriverShipment | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (demoUpdate) {
      setShipment({ tracking_number: 'MAYA-DEMO-LOCAL', public_status: 'Booked' });
      setBusy(false);
      return;
    }
    const access = window.location.hash.slice(1);
    setToken(access);
    if (!access) {
      setError('Open the private driver link shared by the Maya desk.');
      setBusy(false);
      return;
    }
    const openNewLink = () => window.location.reload();
    window.addEventListener('hashchange', openNewLink);
    api<DriverShipment>('driver/shipment', 'POST', { token: access })
      .then(setShipment)
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
    return () => window.removeEventListener('hashchange', openNewLink);
  }, [demoUpdate]);

  async function update(status: DriverAction) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = demoUpdate
        ? await demoUpdate(status)
        : await api<DriverShipment>('driver/shipment', 'POST', { token, status });
      setShipment(result);
      setNotice('Tracking updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not publish this update.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="dashboard-card">
    {busy && <p role="status">Loading…</p>}
    {shipment && <>
      <h2>{shipment.tracking_number}</h2>
      <p>Current status <strong>{shipment.public_status}</strong></p>
      <div className="staff-actions">
        {available.filter(([,previous]) => previous.includes(shipment.public_status)).map(([status]) =>
          <button key={status} type="button" className="button button-red" disabled={busy}
            onClick={() => update(status)}>Mark {status.toLowerCase()}</button>)}
      </div>
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
