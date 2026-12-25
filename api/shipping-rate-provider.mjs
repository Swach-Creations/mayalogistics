import destinationIds from './shipping-destinations.json' with { type: 'json' };
import {
  calculateVolumetricWeightGrams,
  formatPaise,
  gramsToKgString,
  paiseToAmount,
  roundChargeableWeightGrams,
  validateCalculationInput,
} from './shipping-calculator.mjs';

const DEFAULT_RATE_API_URL = 'https://webapi.garudavega.com';
const DEFAULT_BRANCH_ID = '503';
const DEFAULT_RATE_CACHE_TTL_MS = 5 * 60 * 1000;
const LOCATION_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_CACHE_ENTRIES = 500;

const SHIPMENT_TYPE_IDS = {
  Documents: '1',
  'Non-Documents': '2',
  'Commercial Shipment': '3',
};

const BRAND_FILTER_RE = /garuda\s*vega|\bgvl?\b|\b24gv\b/gi;

const locationCache = new Map();
const rateCache = new Map();

function setBounded(map, key, value, ttlMs) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getCached(map, key) {
  const entry = map.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function cleanText(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  return raw
    .replace(BRAND_FILTER_RE, '')
    .replace(/\s+/g, ' ')
    .trim() || fallback;
}

function parseMoneyToPaise(raw) {
  if (raw === null || raw === undefined || raw === '') return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function formatBookingTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function slugifyService(name, fallbackId) {
  const base = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return base || `service-${fallbackId}`;
}

async function postUpstreamJson(url, payload, timeoutMs) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const err = new Error(`Upstream rate HTTP ${res.status}`);
        err.retryable = res.status >= 500 || res.status === 429;
        throw err;
      }
      return await res.json();
    } catch (error) {
      lastError = error;
      if (attempt === 1 || error?.retryable === false) break;
    }
  }
  throw lastError;
}

async function resolveDestinationLocationId(baseUrl, destCountryId, timeoutMs) {
  const key = String(destCountryId);
  const cached = getCached(locationCache, key);
  if (cached !== null) return cached;

  const data = await postUpstreamJson(
    `${baseUrl}/V1/TopCountyLocation`,
    { CountryId: key },
    timeoutMs,
  );
  const lcnId = Number(data?.LcnId);
  if (!Number.isFinite(lcnId) || lcnId <= 0) {
    return null;
  }
  setBounded(locationCache, key, lcnId, LOCATION_CACHE_TTL_MS);
  return lcnId;
}

function normalizeRateRows(rows, meta) {
  if (!Array.isArray(rows)) return [];
  const {
    currency,
    actualWeightKg,
    volumetricWeightKg,
    volumetricDivisor,
    chargeableWeightKg,
    chargeableGrams,
    gstEnabled,
    gstLabel,
    gstRatePercent,
    requiresReview,
  } = meta;

  const results = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (String(row.IsError).toLowerCase() === 'true') continue;
    if (typeof row.ErrorMessage === 'string' && row.ErrorMessage.trim() !== '') continue;

    const subTotalPaise = parseMoneyToPaise(row.SubTotal);
    const totalTaxPaise = parseMoneyToPaise(row.TotalTax);
    const grandTotalPaise = parseMoneyToPaise(row.GrandTotal) || (subTotalPaise + totalTaxPaise);
    if (subTotalPaise <= 0 || grandTotalPaise <= 0) continue;

    const rawPerKg = Number(row.PerKgRate);
    const perKgPaise = Number.isFinite(rawPerKg) && rawPerKg > 0
      ? Math.round(rawPerKg * 100)
      : chargeableGrams > 0
        ? Math.round((grandTotalPaise * 1000) / chargeableGrams)
        : 0;

    const serviceName = cleanText(row.ServicesName, 'International Express');
    const rawId = String(row.ServiceId || slugifyService(serviceName, results.length + 1));
    const expectedTat = cleanText(row.TAT, 'Confirmed on booking');
    const rowCurrency = cleanText(row.CurrencyCd, currency).toUpperCase() || currency;

    results.push({
      serviceId: slugifyService(serviceName, rawId),
      serviceName,
      expectedTat,
      actualWeightKg,
      volumetricWeightKg,
      volumetricDivisor,
      chargeableWeightKg,
      shippingCharges: paiseToAmount(subTotalPaise),
      additionalCharges: 0,
      additionalChargesBreakdown: [],
      gstEnabled,
      gstLabel,
      gstRatePercent: gstEnabled ? gstRatePercent : 0,
      gstAmount: paiseToAmount(totalTaxPaise),
      pricePerKg: paiseToAmount(perKgPaise),
      totalCharges: paiseToAmount(grandTotalPaise),
      formattedTotal: formatPaise(grandTotalPaise, rowCurrency),
      currency: rowCurrency,
      requiresReview,
    });
  }

  results.sort((a, b) => a.shippingCharges - b.shippingCharges);
  return results;
}

export function clearRateProviderCaches() {
  locationCache.clear();
  rateCache.clear();
}

export async function calculateLiveShippingRates(input, config, options = {}) {
  const validation = validateCalculationInput(input, config);
  if (!validation.valid) {
    return {
      status: 'validation_error',
      errors: validation.errors,
      rates: [],
    };
  }

  const req = validation.value;
  const currency = config.currency || 'INR';
  const divisor = typeof config.volumetricDivisor === 'number' && config.volumetricDivisor > 0
    ? config.volumetricDivisor
    : 5000;

  const volumetricGrams = req.dimensions
    ? calculateVolumetricWeightGrams(req.dimensions, divisor)
    : null;
  if (Number.isNaN(volumetricGrams)) {
    return {
      status: 'validation_error',
      errors: ['Dimensions must be positive numbers in centimetres.'],
      rates: [],
    };
  }

  const rawChargeableGrams = volumetricGrams !== null
    ? Math.max(req.actualWeightGrams, volumetricGrams)
    : req.actualWeightGrams;
  const chargeableGrams = roundChargeableWeightGrams(rawChargeableGrams, config.rounding);

  const actualWeightKg = Number(gramsToKgString(req.actualWeightGrams));
  const volumetricWeightKg = volumetricGrams !== null ? Number(gramsToKgString(volumetricGrams)) : null;
  const chargeableWeightKg = Number(gramsToKgString(chargeableGrams));

  const medicineRequiresReview = req.isMedicine && Boolean(config.medicinePolicy?.requiresReview ?? true);
  const summary = {
    originCountry: req.originCountry,
    destinationCountry: req.destinationCountry,
    shipmentType: req.shipmentType,
    isMedicine: req.isMedicine,
    actualWeightKg,
    volumetricWeightKg,
    chargeableWeightKg,
    dimensions: req.dimensions,
    originPincode: req.originPincode || null,
    pickupLocation: req.pickupLocation || null,
    destinationPincode: req.destinationPincode || null,
    volumetricDivisorConfigured: true,
    medicineNotice: req.isMedicine ? (config.medicinePolicy?.notice || '') : null,
  };

  const destCountryId = destinationIds[req.destinationCountry];
  if (!destCountryId) {
    return {
      status: 'rates_unavailable',
      reason: 'route_not_covered',
      message: 'Rates are currently unavailable for this route. Request a personalised quote.',
      currency,
      summary,
      rates: [],
    };
  }

  const consTypeId = SHIPMENT_TYPE_IDS[req.shipmentType] || '2';
  const baseUrl = String(options.baseUrl || process.env.SHIPPING_RATE_API_URL || DEFAULT_RATE_API_URL).replace(/\/+$/, '');
  const branchId = String(options.branchId || process.env.SHIPPING_RATE_BRANCH_ID || DEFAULT_BRANCH_ID);
  const timeoutMs = Number(options.timeoutMs || config.provider?.timeoutMs || DEFAULT_TIMEOUT_MS);
  const cacheTtlMs = Number(options.cacheTtlMs || process.env.SHIPPING_RATE_CACHE_TTL_MS || config.provider?.cacheTtlMs || DEFAULT_RATE_CACHE_TTL_MS);

  const cacheKey = `${destCountryId}|${chargeableWeightKg}|${consTypeId}|${req.isMedicine ? 1 : 0}|${branchId}`;
  const cachedRates = getCached(rateCache, cacheKey);

  let rawRows = cachedRates;
  if (rawRows === null) {
    try {
      const destLcnId = await resolveDestinationLocationId(baseUrl, destCountryId, timeoutMs);
      if (!destLcnId) {
        return {
          status: 'rates_unavailable',
          reason: 'route_not_covered',
          message: 'Rates are currently unavailable for this route. Request a personalised quote.',
          currency,
          summary,
          rates: [],
        };
      }

      const payload = {
        OrgLcnId: '1',
        CustId: branchId,
        ActualWeight: String(chargeableWeightKg),
        ConsType: consTypeId,
        PinCode: '0',
        CarrierId: '18',
        TotalPieces: '0',
        CurLcnId: '1',
        OrgCountryId: '1',
        DestCountryId: String(destCountryId),
        CompanyId: '1',
        DistanceKm: '0.00',
        VehicleModelId: '0',
        CommodityId: req.isMedicine ? '338' : '0',
        Rates_Featch_Type: req.isMedicine ? '6672' : '6666',
        RequestType: '0',
        SubCustomerId: '0',
        MinPrice: '0',
        MaxPrice: '0',
        IsPriceFiltered: '0',
        MinSliderVal: '0',
        ServiceName: '',
        MaxSliderVal: 0,
        ServiceId: '0',
        SortBy: 0,
        LCL_ValidateResults: 0,
        Ismedcine: req.isMedicine ? 1 : 0,
        DtOfBooking: formatBookingTimestamp(),
        DestLcnId: destLcnId,
      };

      rawRows = await postUpstreamJson(`${baseUrl}/V5/GetRatesListV5`, payload, timeoutMs);
      if (Array.isArray(rawRows) && rawRows.length > 0) {
        setBounded(rateCache, cacheKey, rawRows, cacheTtlMs);
      }
    } catch (error) {
      console.error('Shipping rate lookup error:', error?.name || 'Error');
      return {
        status: 'rates_unavailable',
        reason: 'rate_service_unavailable',
        message: 'Live rates are temporarily unavailable for this route. Please try again or request a personalised quote.',
        currency,
        summary,
        rates: [],
      };
    }
  }

  let rates = normalizeRateRows(rawRows, {
    currency,
    actualWeightKg,
    volumetricWeightKg,
    volumetricDivisor: divisor,
    chargeableWeightKg,
    chargeableGrams,
    gstEnabled: Boolean(config.gst?.enabled ?? true),
    gstLabel: config.gst?.label || 'GST',
    gstRatePercent: config.gst?.ratePercent ?? 18,
    requiresReview: medicineRequiresReview,
  });

  if (req.serviceId) {
    rates = rates.filter((rate) => rate.serviceId === req.serviceId);
  }

  if (rates.length === 0) {
    return {
      status: 'rates_unavailable',
      reason: req.isMedicine ? 'medicine_route_unavailable' : 'no_matching_service',
      message: req.isMedicine
        ? 'Instant medicine rates are unavailable for this route. Request a personalised quote for staff review.'
        : 'Rates are currently unavailable for this route. Request a personalised quote.',
      currency,
      summary,
      rates: [],
    };
  }

  return {
    status: 'ok',
    currency,
    summary,
    rates,
  };
}
