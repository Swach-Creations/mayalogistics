import { useCallback, useState } from 'react';
import DeliveryUpdate from './DeliveryUpdate';
import TrackingHistory, { type TrackingEvent } from './TrackingHistory';
import { ShipmentProgress } from './TrackingForm';

const localNumber = 'MAYA-DEMO-LOCAL';
const carrierNumber = '000000123456';
const mayaReference = 'MAYA-0000000000000001';
const scanStatuses = ['Booked', 'In transit', 'Out for delivery', 'Delivered'];

function event(title: string): TrackingEvent {
  return { title, location: null, happened_at: new Date().toISOString() };
}

function Timeline({ number, events }: { number: string; events: TrackingEvent[] }) {
  const latest = events[events.length - 1];
  if (!latest) return <p>Waiting for the first scan.</p>;
  return <section>
    <p>Customer tracking for <strong>{number}</strong></p>
    <h3>{latest.title}</h3>
    <ShipmentProgress shipment={{ tracking_number: number, public_status: latest.title,
      last_updated: latest.happened_at ?? '', events }} />
    <TrackingHistory events={events} />
  </section>;
}

export default function AutomationPreview() {
  const [carrierEvents, setCarrierEvents] = useState<TrackingEvent[]>([]);
  const [driverEvents, setDriverEvents] = useState<TrackingEvent[]>(() => [event('Booked')]);

  const updateDemoDriver = useCallback(async (status: string) => {
    setDriverEvents(events => [...events, event(status)]);
    return { tracking_number: localNumber, public_status: status };
  }, []);

  function scan() {
    setCarrierEvents(events => events.length < scanStatuses.length
      ? [...events, event(scanStatuses[events.length])]
      : events);
  }

  return <div className="dashboard-grid">
    <section className="dashboard-card">
      <h2>Delhivery scan updates</h2>
      <p>Confirmed booking <strong>{mayaReference}</strong></p>
      <p>The first matching scan attaches the waybill. Later scans update the same tracking history.</p>
      <div className="staff-actions">
        <button type="button" className="button button-red" onClick={scan} disabled={carrierEvents.length === scanStatuses.length}>
          {scanStatuses[carrierEvents.length] ? 'Simulate scan: ' + scanStatuses[carrierEvents.length] : 'Delivery complete'}
        </button>
      </div>
      <Timeline number={carrierNumber} events={carrierEvents} />
    </section>
    <section className="dashboard-card">
      <h2>Maya driver updates</h2>
      <p>This is the mobile form a driver opens from the private link or QR code.</p>
      <DeliveryUpdate demoUpdate={updateDemoDriver} />
      <Timeline number={localNumber} events={driverEvents} />
    </section>
  </div>;
}
