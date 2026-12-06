import { useMemo, useState, type FormEvent } from 'react';
import { getSupabaseClient, type InquiryKind } from '../lib/supabase';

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
  fullName: '', phone: '', email: '', shipmentType: 'Domestic export', origin: 'Mangalore, Karnataka',
  destination: '', contents: '', weight: '', dimensions: '', pickupAddress: '', pincode: '', message: '',
};

const referenceCode = (): string => `MAYA-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

export default function RequestForm({ kind }: RequestFormProps) {
  const [values, setValues] = useState<FormValues>(initialValues);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  const isQuote = kind === 'quote';
  const isPickup = kind === 'pickup';
  const title = useMemo(() => isQuote ? 'Request a clear, tailored quote' : isPickup ? 'Arrange a doorstep pickup' : 'Send an enquiry to Maya', [isQuote, isPickup]);

  const update = (key: keyof FormValues, value: string): void => setValues((current) => ({ ...current, [key]: value }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError('');
    setReference('');
    if (!values.fullName.trim() || !values.phone.trim() || (isQuote && !values.destination.trim()) || (isPickup && (!values.pickupAddress.trim() || !values.pincode.trim()))) {
      setError(isQuote ? 'Please add your name, phone, and destination.' : isPickup ? 'Please add your name, phone, pickup address, and PIN code.' : 'Please add your name and phone number.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('The request service is not connected yet. Please use WhatsApp to reach Maya directly.');
      return;
    }

    setBusy(true);
    const code = referenceCode();
    const { error: submitError } = await supabase.from('inquiries').insert({
      reference_code: code,
      kind,
      full_name: values.fullName.trim(),
      phone: values.phone.trim(),
      email: values.email.trim() || null,
      shipment_type: values.shipmentType || null,
      origin: values.origin.trim() || null,
      destination: values.destination.trim() || null,
      contents: values.contents.trim() || null,
      approximate_weight: values.weight.trim() || null,
      dimensions: values.dimensions.trim() || null,
      pickup_address: values.pickupAddress.trim() || null,
      pickup_pincode: values.pincode.trim() || null,
      message: values.message.trim() || null,
    });
    setBusy(false);

    if (submitError) {
      console.error('inquiry submission failed', submitError);
      setError('We could not save your request right now. Please try WhatsApp instead.');
      return;
    }

    setReference(code);
    setValues(initialValues);
  };

  return (
    <form className="form-card" onSubmit={handleSubmit} noValidate>
      <h2>{title}</h2>
      <p className="section-lead">Share the essentials and our team will review the route, packing needs, and next best step.</p>
      <div className="form-grid" style={{ marginTop: 28 }}>
        <div className="form-field">
          <label htmlFor="fullName">Full name <span>*</span></label>
          <input className="input-control" id="fullName" value={values.fullName} onChange={(event) => update('fullName', event.target.value)} placeholder="Your name" required />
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
              <option>Domestic export</option><option>International export</option><option>International import</option><option>Commercial shipment</option>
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
