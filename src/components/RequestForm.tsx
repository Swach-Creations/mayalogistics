import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, type InquiryKind } from '../lib/api';
import type { QuotePrefillDetail } from './ShippingCalculator';

type RequestFormProps = {
  kind: InquiryKind;
};

type FormValues = {
  fullName: string;
  phone: string;
  email: string;
  shipmentType: string;
  origin: string;
  destination: string;
  contents: string;
  weight: string;
  dimensions: string;
  pickupAddress: string;
  pincode: string;
  message: string;
};

const initialValues: FormValues = {
  fullName: '', phone: '', email: '', shipmentType: 'Domestic shipping', origin: 'Mangalore, Karnataka',
  destination: '', contents: '', weight: '', dimensions: '', pickupAddress: '', pincode: '', message: '',
};


export default function RequestForm({ kind }: RequestFormProps) {
  const [values, setValues] = useState<FormValues>(initialValues);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [prefillNotice, setPrefillNotice] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const fullNameRef = useRef<HTMLInputElement>(null);

  const isQuote = kind === 'quote';
  const isPickup = kind === 'pickup';
  const title = useMemo(() => isQuote ? 'Request a clear, tailored quote' : isPickup ? 'Arrange a doorstep pickup' : 'Send an enquiry to Maya', [isQuote, isPickup]);

  const update = (key: keyof FormValues, value: string): void => setValues((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    if (!isQuote) return;
    const handlePrefill = (event: Event) => {
      const detail = (event as CustomEvent<QuotePrefillDetail>).detail;
      if (!detail) return;

      const mappedType = detail.shipmentType === 'Commercial Shipment'
        ? 'Commercial shipment'
        : 'International export';

      const originParts = [detail.pickupLocation, detail.originPincode, detail.originName].filter(Boolean);
      const destinationParts = [detail.destinationName, detail.destinationPincode].filter(Boolean);
      const summaryLines = [
        detail.serviceName ? `Selected service: ${detail.serviceName}` : '',
        detail.estimateText ? `Estimated charge: ${detail.estimateText} (estimate only)` : '',
        detail.chargeableWeightKg ? `Chargeable weight: ${detail.chargeableWeightKg} kg` : '',
        `Shipment category: ${detail.shipmentType}`,
        detail.isMedicine ? 'Contains medicine: Yes (staff review & documentation required)' : 'Contains medicine: No',
      ].filter(Boolean);

      setValues((current) => ({
        ...current,
        shipmentType: mappedType,
        origin: originParts.length ? originParts.join(', ') : current.origin,
        destination: destinationParts.join(', ') || current.destination,
        contents: detail.isMedicine ? 'Medicine (prescription review required)' : detail.shipmentType,
        weight: detail.weightKg ? `${detail.weightKg} kg` : current.weight,
        dimensions: detail.dimensions || current.dimensions,
        message: summaryLines.join('\n').slice(0, 600),
      }));
      setError('');
      setReference('');
      setPrefillNotice('Shipment details copied from the calculator. Add your name and phone number to request your quote.');

      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.setTimeout(() => {
        fullNameRef.current?.focus({ preventScroll: true });
      }, 250);
    };

    window.addEventListener('maya:quote-prefill', handlePrefill);
    try {
      const pendingRaw = sessionStorage.getItem('maya:pending-quote-prefill');
      if (pendingRaw) {
        sessionStorage.removeItem('maya:pending-quote-prefill');
        const pending = JSON.parse(pendingRaw) as QuotePrefillDetail;
        window.dispatchEvent(new CustomEvent<QuotePrefillDetail>('maya:quote-prefill', { detail: pending }));
      }
    } catch {
      // Ignore storage or JSON parse errors.
    }
    return () => window.removeEventListener('maya:quote-prefill', handlePrefill);
  }, [isQuote]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError('');
    setReference('');
    if (!values.fullName.trim() || !values.phone.trim() || (isQuote && !values.destination.trim()) || (isPickup && (!values.pickupAddress.trim() || !values.pincode.trim()))) {
      setError(isQuote ? 'Please add your name, phone, and destination.' : isPickup ? 'Please add your name, phone, pickup address, and PIN code.' : 'Please add your name and phone number.');
      return;
    }

    setBusy(true);
    try {
      const result = await api<{reference:string}>('requests', 'POST', {...values, kind});
      setReference(result.reference);
      setValues(initialValues);
      setPrefillNotice('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save your request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} className="form-card" onSubmit={handleSubmit}>
      <h2>{title}</h2>
      <p className="section-lead">Share the essentials and our team will review the route, packing needs, and next best step.</p>
      {prefillNotice && (
        <div className="calc-prefill-banner" role="status">
          <span>{prefillNotice}</span>
          <button type="button" aria-label="Dismiss notice" onClick={() => setPrefillNotice('')}>×</button>
        </div>
      )}
      <div className="form-grid" style={{ marginTop: 28 }}>
        <div className="form-field">
          <label htmlFor="fullName">Full name <span>*</span></label>
          <input ref={fullNameRef} className="input-control" id="fullName" value={values.fullName} onChange={(event) => update('fullName', event.target.value)} placeholder="Your name" required />
        </div>
        <div className="form-field">
          <label htmlFor="phone">Phone number <span>*</span></label>
          <input className="input-control" id="phone" value={values.phone} onChange={(event) => update('phone', event.target.value)} placeholder="+91 XXXXX XXXXX" required />
        </div>
        <div className="form-field full">
          <label htmlFor="email">Email address</label>
          <input className="input-control" id="email" type="email" value={values.email} onChange={(event) => update('email', event.target.value)} placeholder="you@example.com" />
        </div>
        {isQuote && <>
          <div className="form-field">
            <label htmlFor="shipmentType">Shipment type</label>
            <select className="form-select" id="shipmentType" value={values.shipmentType} onChange={(event) => update('shipmentType', event.target.value)}>
              <option>Domestic shipping</option><option>International export</option><option>International import</option><option>Commercial shipment</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="origin">Origin</label>
            <input className="input-control" id="origin" value={values.origin} onChange={(event) => update('origin', event.target.value)} placeholder="City, country" />
          </div>
          <div className="form-field full">
            <label htmlFor="destination">Destination <span>*</span></label>
            <input className="input-control" id="destination" value={values.destination} onChange={(event) => update('destination', event.target.value)} placeholder="City, country" required />
          </div>
        </>}
        {isPickup && <>
          <div className="form-field full">
            <label htmlFor="pickupAddress">Pickup address <span>*</span></label>
            <textarea className="input-control" id="pickupAddress" value={values.pickupAddress} onChange={(event) => update('pickupAddress', event.target.value)} placeholder="House, street, locality, Mangalore" required />
          </div>
          <div className="form-field">
            <label htmlFor="pincode">Pickup PIN code <span>*</span></label>
            <input className="input-control" id="pincode" value={values.pincode} onChange={(event) => update('pincode', event.target.value)} placeholder="575001" required />
          </div>
          <div className="form-field">
            <label htmlFor="pickupContents">Parcel contents</label>
            <input className="input-control" id="pickupContents" value={values.contents} onChange={(event) => update('contents', event.target.value)} placeholder="What are you sending?" />
          </div>
        </>}
        {!isPickup && <>
          <div className="form-field">
            <label htmlFor="contents">Parcel contents</label>
            <input className="input-control" id="contents" value={values.contents} onChange={(event) => update('contents', event.target.value)} placeholder="Documents, clothing, samples..." />
          </div>
          <div className="form-field">
            <label htmlFor="weight">Approx. weight</label>
            <input className="input-control" id="weight" value={values.weight} onChange={(event) => update('weight', event.target.value)} placeholder="e.g. 4 kg" />
          </div>
          <div className="form-field full">
            <label htmlFor="dimensions">Parcel dimensions</label>
            <input className="input-control" id="dimensions" value={values.dimensions} onChange={(event) => update('dimensions', event.target.value)} placeholder="Length × width × height, if known" />
          </div>
        </>}
        <div className="form-field full">
          <label htmlFor="message">Additional details</label>
          <textarea className="input-control" id="message" value={values.message} onChange={(event) => update('message', event.target.value)} placeholder="Tell us about urgency, fragile items, or anything else we should know." maxLength={600} />
        </div>
      </div>
      <button className="button button-red form-submit" type="submit" disabled={busy}>{busy ? 'Sending request…' : isPickup ? 'Request free pickup →' : isQuote ? 'Request my quote →' : 'Send enquiry →'}</button>
      <p className="form-footnote">Your request is reviewed by Maya staff. Final charges are confirmed after packing and weighing.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {reference && <div className="reference-card" role="status"><strong>Request received</strong><span>Reference {reference}. Keep this number and use WhatsApp if you need to follow up.</span></div>}
    </form>
  );
}
