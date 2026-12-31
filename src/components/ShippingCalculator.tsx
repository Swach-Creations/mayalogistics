import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { destinationCountries, originCountries as defaultOriginCountries, countryByCode } from '../lib/countries';

export type QuotePrefillDetail = {
  originCountry: string;
  originName: string;
  destinationCountry: string;
  destinationName: string;
  destinationPincode?: string;
  originPincode?: string;
  pickupLocation?: string;
  shipmentType: string;
  weightKg: string;
  dimensions?: string;
  isMedicine: boolean;
  serviceName?: string;
  chargeableWeightKg?: number;
  estimateText?: string;
  currency?: string;
};

type PublicConfig = {
  configured: boolean;
  currency: string;
  originCountries: { code: string; name: string }[];
  maxWeightKg: number;
  hasVolumetricDivisor: boolean;
  gst: { enabled: boolean; ratePercent: number; label: string };
  shipmentTypes: string[];
  pincodeCountries: string[];
  medicinePolicy: {
    requiresReview: boolean;
    allowInstantRate: boolean;
    maxWeightKg: number;
    maxSupplyMonths: number;
    notice: string;
  };
  availableServices: { id: string; name: string }[];
};

type RateResult = {
  serviceId: string;
  serviceName: string;
  expectedTat: string;
  actualWeightKg: number;
  volumetricWeightKg: number | null;
  volumetricDivisor: number | null;
  chargeableWeightKg: number;
  shippingCharges: number;
  additionalCharges: number;
  additionalChargesBreakdown: { id: string; label: string; amount: number }[];
  gstEnabled: boolean;
  gstLabel: string;
  gstRatePercent: number;
  gstAmount: number;
  pricePerKg: number;
  totalCharges: number;
  formattedTotal: string;
  currency: string;
  requiresReview: boolean;
};

type CalcResponse = {
  status: 'ok' | 'rates_unavailable' | 'validation_error';
  reason?: string;
  message?: string;
  errors?: string[];
  currency?: string;
  rates: RateResult[];
};

const FALLBACK_CONFIG: PublicConfig = {
  configured: false,
  currency: 'INR',
  originCountries: [...defaultOriginCountries],
  maxWeightKg: 70,
  hasVolumetricDivisor: false,
  gst: { enabled: false, ratePercent: 18, label: 'GST' },
  shipmentTypes: ['Non-Documents', 'Documents', 'Commercial Shipment'],
  pincodeCountries: ['AU', 'NZ'],
  medicinePolicy: {
    requiresReview: true,
    allowInstantRate: false,
    maxWeightKg: 1,
    maxSupplyMonths: 3,
    notice:
      'Medicine shipments require staff review and supporting documentation (such as a valid prescription and purchase invoice) before acceptance. Availability depends on destination-country regulations.',
  },
  availableServices: [],
};

function formatCurrency(amount: number, currency = 'INR'): string {
  if (currency === 'INR') {
    return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ShippingCalculator() {
  const idPrefix = useId();
  const [config, setConfig] = useState<PublicConfig>(FALLBACK_CONFIG);
  const [originCountry, setOriginCountry] = useState('IN');
  const [destinationCode, setDestinationCode] = useState('');
  const [destinationQuery, setDestinationQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMedicine, setIsMedicine] = useState(false);
  const [weightKg, setWeightKg] = useState('');
  const [shipmentType, setShipmentType] = useState('Non-Documents');
  const [lengthCm, setLengthCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [originPincode, setOriginPincode] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [destinationPincode, setDestinationPincode] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState<CalcResponse | null>(null);
  const [transferred, setTransferred] = useState('');
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const [isDesktop, setIsDesktop] = useState(false);

  const comboRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const lastScrolledResponseRef = useRef<CalcResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/shipping/config', { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
        return (await res.json()) as PublicConfig;
      })
      .then((data) => {
        if (!active || !data) return;
        setConfig(data);
        if (data.originCountries?.length && !data.originCountries.some((c) => c.code === originCountry)) {
          setOriginCountry(data.originCountries[0].code);
        }
        if (data.shipmentTypes?.length && !data.shipmentTypes.includes(shipmentType)) {
          setShipmentType(data.shipmentTypes[0]);
        }
      })
      .catch(() => {
        // Keep safe unconfigured defaults when the backend API is offline.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (window.location.hash !== '#shipping-calculator') return;
    const frame = requestAnimationFrame(() => {
      document.getElementById('shipping-calculator')?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    setPortalContainer(document.getElementById('shipping-calculator-results'));
    const mq = window.matchMedia('(min-width: 981px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!response || !isDesktop || !portalContainer) return;
    if (lastScrolledResponseRef.current === response) return;
    lastScrolledResponseRef.current = response;
    const frame = requestAnimationFrame(() => {
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      portalContainer.scrollIntoView({ behavior, block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [response, isDesktop, portalContainer]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const filteredCountries = useMemo(() => {
    const q = destinationQuery.trim().toLowerCase();
    const list = destinationCountries.filter((c) => c.code !== originCountry);
    if (!q) return list;
    return list.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q,
    );
  }, [destinationQuery, originCountry]);

  useEffect(() => {
    setActiveIndex(0);
  }, [destinationQuery]);

  const selectedDestination = destinationCode ? countryByCode.get(destinationCode) ?? null : null;
  const needsDestinationPostal = Boolean(
    destinationCode && config.pincodeCountries.includes(destinationCode),
  );
  const maxAllowedWeight = isMedicine
    ? Math.min(config.medicinePolicy.maxWeightKg, config.maxWeightKg)
    : config.maxWeightKg;

  const selectDestination = (code: string, name: string) => {
    setDestinationCode(code);
    setDestinationQuery(name);
    setDropdownOpen(false);
    setError('');
    setResponse(null);
    if (!config.pincodeCountries.includes(code)) {
      setDestinationPincode('');
    }
  };

  const handleComboKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setDropdownOpen(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((idx) => Math.min(idx + 1, Math.max(0, filteredCountries.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((idx) => Math.max(idx - 1, 0));
    } else if (event.key === 'Enter' && dropdownOpen) {
      event.preventDefault();
      const chosen = filteredCountries[activeIndex];
      if (chosen) selectDestination(chosen.code, chosen.name);
    } else if (event.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  useEffect(() => {
    if (!dropdownOpen || !listRef.current) return;
    const activeItem = listRef.current.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    activeItem?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, dropdownOpen]);

  const validateLocal = (): string | null => {
    if (!selectedDestination) {
      return destinationQuery.trim()
        ? 'Select a supported destination country from the list.'
        : 'Please select a destination country.';
    }
    if (selectedDestination.code === originCountry) {
      return 'Destination country must be different from the origin country.';
    }
    const wText = weightKg.trim();
    if (!wText || !/^\d+(?:\.\d{1,3})?$/.test(wText)) {
      return 'Enter a valid parcel weight in kg (e.g. 2.5).';
    }
    const wNum = Number(wText);
    if (!Number.isFinite(wNum) || wNum <= 0) {
      return 'Weight must be greater than 0 kg.';
    }
    if (wNum > maxAllowedWeight) {
      return isMedicine
        ? `Medicine consignments are capped at ${maxAllowedWeight} kg per shipment. Contact Maya for guidance.`
        : `Maximum supported weight is ${maxAllowedWeight} kg. Request a custom quote for heavier cargo.`;
    }
    const dimsProvided = [lengthCm, widthCm, heightCm].filter((v) => v.trim() !== '').length;
    if (dimsProvided > 0 && dimsProvided < 3) {
      return 'Enter length, width, and height together, or leave all three blank.';
    }
    if (dimsProvided === 3) {
      for (const val of [lengthCm, widthCm, heightCm]) {
        const trimmed = val.trim();
        if (!/^\d+(?:\.\d{1})?$/.test(trimmed) || Number(trimmed) <= 0) {
          return 'Dimensions must be positive numbers in centimetres.';
        }
      }
    }
    if (originPincode.trim() && !/^[1-9]\d{5}$/.test(originPincode.trim())) {
      return 'Enter a valid 6-digit Indian origin PIN code, or leave it blank.';
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setTransferred('');
    setResponse(null);

    const validationError = validateLocal();
    if (validationError) {
      setError(validationError);
      return;
    }

    const payload = {
      originCountry,
      destinationCountry: selectedDestination!.code,
      shipmentType,
      isMedicine,
      weightKg: weightKg.trim(),
      dimensions:
        lengthCm.trim() && widthCm.trim() && heightCm.trim()
          ? { lengthCm: lengthCm.trim(), widthCm: widthCm.trim(), heightCm: heightCm.trim() }
          : undefined,
      originPincode: originPincode.trim() || undefined,
      pickupLocation: pickupLocation.trim() || undefined,
      destinationPincode: destinationPincode.trim() || undefined,
      serviceId: serviceId || undefined,
    };

    setBusy(true);
    try {
      const res = await fetch('/api/shipping/calculate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as (CalcResponse & { error?: string }) | null;
      if (res.status === 400 && data?.errors?.length) {
        setError(data.errors[0]);
        return;
      }
      if (!res.ok || !data || !res.headers.get('content-type')?.includes('application/json')) {
        setResponse({
          status: 'rates_unavailable',
          reason: isMedicine ? 'medicine_review_required' : 'pricing_not_configured',
          message: isMedicine
            ? 'Medicine consignments require staff review before pricing and acceptance. Request a personalised quote.'
            : 'Rates are currently unavailable for this route. Request a personalised quote.',
          currency: config.currency,
          rates: [],
        });
        return;
      }
      setResponse(data);
    } catch {
      setResponse({
        status: 'rates_unavailable',
        reason: isMedicine ? 'medicine_review_required' : 'pricing_not_configured',
        message: isMedicine
          ? 'Medicine consignments require staff review before pricing and acceptance. Request a personalised quote.'
          : 'Rates are currently unavailable for this route. Request a personalised quote.',
        currency: config.currency,
        rates: [],
      });
    } finally {
      setBusy(false);
    }
  };

  const transferToQuoteForm = (rate?: RateResult) => {
    const originObj = config.originCountries.find((c) => c.code === originCountry);
    const dimText =
      lengthCm.trim() && widthCm.trim() && heightCm.trim()
        ? `${lengthCm.trim()} × ${widthCm.trim()} × ${heightCm.trim()} cm`
        : undefined;

    const detail: QuotePrefillDetail = {
      originCountry,
      originName: originObj?.name || 'India',
      destinationCountry: selectedDestination?.code || '',
      destinationName: selectedDestination?.name || destinationQuery.trim(),
      destinationPincode: destinationPincode.trim() || undefined,
      originPincode: originPincode.trim() || undefined,
      pickupLocation: pickupLocation.trim() || undefined,
      shipmentType,
      weightKg: weightKg.trim(),
      dimensions: dimText,
      isMedicine,
      serviceName: rate?.serviceName,
      chargeableWeightKg: rate?.chargeableWeightKg,
      estimateText: rate ? `${rate.formattedTotal} (${rate.currency})` : undefined,
      currency: rate?.currency,
    };

    if (!document.querySelector('.form-card')) {
      try {
        sessionStorage.setItem('maya:pending-quote-prefill', JSON.stringify(detail));
      } catch {
        // Ignore storage errors and still navigate to the quote form.
      }
      window.location.assign('/request-quote/');
      return;
    }

    window.dispatchEvent(new CustomEvent<QuotePrefillDetail>('maya:quote-prefill', { detail }));
    setTransferred(
      rate
        ? `Added ${rate.serviceName} estimate to the quote form.`
        : 'Added your shipment details to the quote form.',
    );
  };

  const whatsappMessage = useMemo(() => {
    const parts = [
      'Hi Maya Logistics, I would like an international shipping quote.',
      selectedDestination ? `Destination: ${selectedDestination.name}` : '',
      weightKg.trim() ? `Weight: ${weightKg.trim()} kg` : '',
      `Type: ${shipmentType}`,
      isMedicine ? 'Medicine: Yes (review required)' : '',
      lengthCm.trim() && widthCm.trim() && heightCm.trim()
        ? `Dimensions: ${lengthCm.trim()} x ${widthCm.trim()} x ${heightCm.trim()} cm`
        : '',
      originPincode.trim() ? `Origin PIN: ${originPincode.trim()}` : '',
    ].filter(Boolean);
    return `https://wa.me/919187307510?text=${encodeURIComponent(parts.join('\n'))}`;
  }, [selectedDestination, weightKg, shipmentType, isMedicine, lengthCm, widthCm, heightCm, originPincode]);

  const comboListId = `${idPrefix}-dest-listbox`;

  return (
    <section id="shipping-calculator" className="calc-card" aria-labelledby={`${idPrefix}-title`}>
      <div className="calc-header">
        <span className="kicker">Rate estimator</span>
        <h2 id={`${idPrefix}-title`}>International Shipping Calculator</h2>
        <p className="calc-subtitle">
          Check route details, weight rules, and available shipping estimates from India.
        </p>
      </div>

      <form className="calc-form" onSubmit={handleSubmit} noValidate>
        <div className="calc-grid">
          <div className="form-field">
            <label htmlFor={`${idPrefix}-origin`}>Origin country <span>*</span></label>
            <select
              className="form-select"
              id={`${idPrefix}-origin`}
              value={originCountry}
              onChange={(event) => {
                setOriginCountry(event.target.value);
                setResponse(null);
              }}
            >
              {config.originCountries.map((country) => (
                <option key={country.code} value={country.code}>{country.name}</option>
              ))}
            </select>
          </div>

          <div className="form-field calc-combobox" ref={comboRef}>
            <label htmlFor={`${idPrefix}-dest`}>Destination country <span>*</span></label>
            <div className="calc-combo-wrap">
              <input
                id={`${idPrefix}-dest`}
                className="input-control"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={dropdownOpen}
                aria-controls={comboListId}
                aria-activedescendant={
                  dropdownOpen && filteredCountries[activeIndex]
                    ? `${idPrefix}-opt-${filteredCountries[activeIndex].code}`
                    : undefined
                }
                autoComplete="off"
                placeholder="Search country..."
                value={destinationQuery}
                onFocus={() => setDropdownOpen(true)}
                onChange={(event) => {
                  const next = event.target.value;
                  setDestinationQuery(next);
                  setDestinationCode('');
                  setDropdownOpen(true);
                  setResponse(null);
                  const exact = destinationCountries.find(
                    (c) => c.code !== originCountry && c.name.toLowerCase() === next.trim().toLowerCase(),
                  );
                  if (exact) setDestinationCode(exact.code);
                }}
                onKeyDown={handleComboKeyDown}
              />
              {destinationQuery && (
                <button
                  type="button"
                  className="calc-combo-clear"
                  aria-label="Clear destination country"
                  onClick={() => {
                    setDestinationQuery('');
                    setDestinationCode('');
                    setDestinationPincode('');
                    setResponse(null);
                    setDropdownOpen(true);
                  }}
                >
                  ×
                </button>
              )}
            </div>
            {dropdownOpen && (
              <ul id={comboListId} ref={listRef} className="calc-combo-list" role="listbox" aria-label="Destination countries">
                {filteredCountries.length === 0 ? (
                  <li className="calc-combo-empty">No matching country found.</li>
                ) : (
                  filteredCountries.map((country, idx) => (
                    <li
                      key={country.code}
                      id={`${idPrefix}-opt-${country.code}`}
                      data-idx={idx}
                      role="option"
                      aria-selected={country.code === destinationCode}
                      className={idx === activeIndex ? 'is-active' : undefined}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        selectDestination(country.code, country.name);
                      }}
                    >
                      <span>{country.name}</span>
                      <small>{country.code}</small>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        </div>

        <fieldset className="calc-radio-row">
          <legend>Does the consignment contain medicine? <span>*</span></legend>
          <div className="calc-radio-group">
            <label className={isMedicine ? 'calc-pill is-selected' : 'calc-pill'}>
              <input
                type="radio"
                name={`${idPrefix}-medicine`}
                value="yes"
                checked={isMedicine}
                onChange={() => {
                  setIsMedicine(true);
                  setResponse(null);
                  setError('');
                }}
              />
              <span>Yes</span>
            </label>
            <label className={!isMedicine ? 'calc-pill is-selected' : 'calc-pill'}>
              <input
                type="radio"
                name={`${idPrefix}-medicine`}
                value="no"
                checked={!isMedicine}
                onChange={() => {
                  setIsMedicine(false);
                  setResponse(null);
                  setError('');
                }}
              />
              <span>No</span>
            </label>
          </div>
        </fieldset>

        {isMedicine && (
          <div className="calc-policy-note" role="note">
            <strong>Medicine review required</strong>
            <p>{config.medicinePolicy.notice}</p>
            <p>Maximum weight for medicine shipments: {config.medicinePolicy.maxWeightKg} kg (up to {config.medicinePolicy.maxSupplyMonths} months’ supply).</p>
          </div>
        )}

        <div className="calc-grid">
          <div className="form-field">
            <label htmlFor={`${idPrefix}-weight`}>Weight (KG) <span>*</span></label>
            <input
              id={`${idPrefix}-weight`}
              className="input-control"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              max={maxAllowedWeight}
              value={weightKg}
              onChange={(event) => {
                setWeightKg(event.target.value);
                setError('');
                setResponse(null);
              }}
              placeholder={isMedicine ? `e.g. 0.5 (max ${maxAllowedWeight})` : `Enter weight (max ${maxAllowedWeight})`}
            />
          </div>

          <div className="form-field">
            <label htmlFor={`${idPrefix}-type`}>Shipment type <span>*</span></label>
            <select
              id={`${idPrefix}-type`}
              className="form-select"
              value={shipmentType}
              onChange={(event) => {
                setShipmentType(event.target.value);
                setResponse(null);
              }}
            >
              {config.shipmentTypes.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>
        </div>

        <fieldset className="calc-sub-group">
          <legend>Parcel dimensions (optional)</legend>
          <p className="calc-hint">Dimensions in centimetres can affect the final charge when volumetric weight exceeds actual weight.</p>
          <div className="calc-dims-grid">
            <div className="form-field">
              <label htmlFor={`${idPrefix}-len`}>Length (CM)</label>
              <input
                id={`${idPrefix}-len`}
                className="input-control"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                placeholder="L"
                value={lengthCm}
                onChange={(event) => {
                  setLengthCm(event.target.value);
                  setResponse(null);
                }}
              />
            </div>
            <div className="form-field">
              <label htmlFor={`${idPrefix}-wid`}>Width (CM)</label>
              <input
                id={`${idPrefix}-wid`}
                className="input-control"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                placeholder="W"
                value={widthCm}
                onChange={(event) => {
                  setWidthCm(event.target.value);
                  setResponse(null);
                }}
              />
            </div>
            <div className="form-field">
              <label htmlFor={`${idPrefix}-hei`}>Height (CM)</label>
              <input
                id={`${idPrefix}-hei`}
                className="input-control"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                placeholder="H"
                value={heightCm}
                onChange={(event) => {
                  setHeightCm(event.target.value);
                  setResponse(null);
                }}
              />
            </div>
          </div>
        </fieldset>

        <div className="calc-grid">
          <div className="form-field">
            <label htmlFor={`${idPrefix}-pin`}>Origin PIN code</label>
            <input
              id={`${idPrefix}-pin`}
              className="input-control"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="e.g. 575001"
              value={originPincode}
              onChange={(event) => {
                setOriginPincode(event.target.value);
                setResponse(null);
              }}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${idPrefix}-loc`}>Pickup location</label>
            <input
              id={`${idPrefix}-loc`}
              className="input-control"
              type="text"
              maxLength={120}
              placeholder="e.g. Mangalore"
              value={pickupLocation}
              onChange={(event) => setPickupLocation(event.target.value)}
            />
          </div>
        </div>

        {needsDestinationPostal && (
          <div className="form-field">
            <label htmlFor={`${idPrefix}-dest-pin`}>Destination postal code (optional)</label>
            <input
              id={`${idPrefix}-dest-pin`}
              className="input-control"
              type="text"
              maxLength={12}
              placeholder="Used for postal-zone pricing where applicable"
              value={destinationPincode}
              onChange={(event) => {
                setDestinationPincode(event.target.value);
                setResponse(null);
              }}
            />
          </div>
        )}

        {config.availableServices.length > 0 && (
          <div className="form-field">
            <label htmlFor={`${idPrefix}-service`}>Service type</label>
            <select
              id={`${idPrefix}-service`}
              className="form-select"
              value={serviceId}
              onChange={(event) => {
                setServiceId(event.target.value);
                setResponse(null);
              }}
            >
              <option value="">All available services</option>
              {config.availableServices.map((svc) => (
                <option key={svc.id} value={svc.id}>{svc.name}</option>
              ))}
            </select>
          </div>
        )}

        {error && <p className="form-error calc-error" role="alert">{error}</p>}

        <button className="button button-dark calc-submit" type="submit" disabled={busy}>
          {busy ? 'Calculating…' : <>Check price <span aria-hidden="true">→</span></>}
        </button>
      </form>

      {(() => {
        const hasOk = Boolean(response && response.status === 'ok' && response.rates.length > 0);
        const hasUnavailable = Boolean(response && response.status === 'rates_unavailable');
        if (!hasOk && !hasUnavailable && !transferred) return null;

        const resultsContent = (
          <>
            {hasOk && response && (
              <div className="calc-results" aria-live="polite">
                <h3>Available shipping estimates</h3>
                <div className="calc-rate-list">
                  {response.rates.map((rate) => (
                    <article key={rate.serviceId} className="calc-rate-card">
                      <div className="calc-rate-head">
                        <div>
                          <span className="calc-service-badge">{rate.serviceName}</span>
                          <p className="calc-tat">Expected TAT: {rate.expectedTat}</p>
                        </div>
                        <div className="calc-total">
                          <span>Estimated total</span>
                          <strong>{rate.formattedTotal}</strong>
                        </div>
                      </div>
                      <dl className="calc-breakdown">
                        <div><dt>Actual weight</dt><dd>{rate.actualWeightKg} kg</dd></div>
                        {rate.volumetricWeightKg !== null && (
                          <div><dt>Volumetric weight</dt><dd>{rate.volumetricWeightKg} kg</dd></div>
                        )}
                        <div><dt>Chargeable weight</dt><dd>{rate.chargeableWeightKg} kg</dd></div>
                        <div><dt>Shipping charges</dt><dd>{formatCurrency(rate.shippingCharges, rate.currency)}</dd></div>
                        {rate.additionalCharges > 0 && (
                          <div><dt>Additional charges</dt><dd>{formatCurrency(rate.additionalCharges, rate.currency)}</dd></div>
                        )}
                        {rate.gstEnabled && (
                          <div><dt>{rate.gstLabel} ({rate.gstRatePercent}%)</dt><dd>{formatCurrency(rate.gstAmount, rate.currency)}</dd></div>
                        )}
                        <div><dt>Price per kg</dt><dd>{formatCurrency(rate.pricePerKg, rate.currency)}</dd></div>
                      </dl>
                      {rate.requiresReview && (
                        <p className="calc-review-hint">Staff review and supporting prescription documents are required before acceptance.</p>
                      )}
                      <button
                        type="button"
                        className="button button-red button-small calc-use-btn"
                        onClick={() => transferToQuoteForm(rate)}
                      >
                        Use this estimate / Request this service <span aria-hidden="true">→</span>
                      </button>
                    </article>
                  ))}
                </div>
                <p className="calc-disclaimer">
                  Displayed charges are estimates based on the information provided. Final shipping charges are confirmed after physical inspection, packing and weighing. Customs duties and other destination-country charges may apply separately.
                </p>
              </div>
            )}

            {hasUnavailable && response && (
              <div className="calc-unavailable" role="status" aria-live="polite">
                <strong>{response.message || 'Rates are currently unavailable for this route. Request a personalised quote.'}</strong>
                <dl className="calc-summary-mini">
                  <div><dt>Route</dt><dd>{config.originCountries.find((c) => c.code === originCountry)?.name || 'India'} → {selectedDestination?.name || destinationQuery}</dd></div>
                  <div><dt>Weight entered</dt><dd>{weightKg.trim()} kg</dd></div>
                  <div><dt>Shipment type</dt><dd>{shipmentType}</dd></div>
                  {isMedicine && <div><dt>Medicine</dt><dd>Yes (staff review required)</dd></div>}
                  {lengthCm.trim() && widthCm.trim() && heightCm.trim() && (
                    <div><dt>Dimensions</dt><dd>{lengthCm.trim()} × {widthCm.trim()} × {heightCm.trim()} cm</dd></div>
                  )}
                </dl>
                <p className="calc-disclaimer">
                  Displayed charges are estimates based on the information provided. Final shipping charges are confirmed after physical inspection, packing and weighing. Customs duties and other destination-country charges may apply separately.
                </p>
                <div className="calc-unavailable-actions">
                  <button
                    type="button"
                    className="button button-red button-small"
                    onClick={() => transferToQuoteForm()}
                  >
                    Use these details in quote form <span aria-hidden="true">→</span>
                  </button>
                  <a className="button button-outline button-small" href={whatsappMessage} target="_blank" rel="noopener noreferrer">
                    Enquire on WhatsApp <span aria-hidden="true">↗</span>
                  </a>
                </div>
              </div>
            )}

            {transferred && (
              <p className="calc-transferred" role="status">{transferred}</p>
            )}
          </>
        );

        return isDesktop && portalContainer
          ? createPortal(resultsContent, portalContainer)
          : resultsContent;
      })()}
    </section>
  );
}
