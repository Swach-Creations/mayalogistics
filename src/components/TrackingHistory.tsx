export type TrackingEvent = { title: string; location?: string | null; happened_at?: string | null };

export function TrackingTime({ value }: { value: string }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return <time dateTime={date.toISOString()}>
    {date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
  </time>;
}

export default function TrackingHistory({ events }: { events: TrackingEvent[] }) {
  return <section className="tracking-history">
    <h3>Tracking history</h3>
    {events.length ? <ol className="timeline">
      {events.map((event, index) => <li className="timeline-item" key={index}>
        <span className="timeline-dot" aria-hidden="true" />
        <div>
          <strong>{event.title}</strong>
          <div className="timeline-details">
            {event.location && <span>{event.location}</span>}
            {event.happened_at && <TrackingTime value={event.happened_at} />}
          </div>
        </div>
      </li>)}
    </ol> : <p className="tracking-muted">No tracking events yet.</p>}
  </section>;
}
