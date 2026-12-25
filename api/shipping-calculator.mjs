const COUNTRY_CODE_RE = /^[A-Z]{2}$/;
const PINCODE_RE = /^[A-Za-z0-9 -]{3,12}$/;
const DECIMAL_RE = /^\d+(?:\.\d{1,3})?$/;

function roundHalfUp(numerator, denominator) {
  const num = BigInt(numerator);
  const den = BigInt(denominator);
  return Number((2n * num + den) / (2n * den));
}

/**
 * Parse a decimal number or numeric string strictly into integer scaled units
 * without binary floating-point drift (e.g. kg -> grams with scale = 1000).
 */
export function parseScaledDecimal(raw, scaleDigits = 3) {
  if (raw === null || raw === undefined || raw === '') return null;
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!text || !DECIMAL_RE.test(text)) return NaN;
  const [whole, frac = ''] = text.split('.');
  const padded = (frac + '0'.repeat(scaleDigits)).slice(0, scaleDigits);
  const scale = 10 ** scaleDigits;
  return Number(whole) * scale + Number(padded);
}

export function gramsToKgString(grams) {
  const whole = Math.floor(grams / 1000);
  const rem = grams % 1000;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(3, '0').replace(/0+$/, '')}`;
}

export function paiseToAmount(paise) {
  return Number((paise / 100).toFixed(2));
}

export function formatPaise(paise, currency = 'INR') {
  const amount = paiseToAmount(paise);
  if (currency === 'INR') {
    return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Round chargeable weight up to the configured step in integer grams.
 * Handles below, strictly equal to, and above the threshold explicitly.
 */
export function roundChargeableWeightGrams(weightGrams, rounding) {
  const thresholdGrams = Math.round((rounding?.belowThresholdKg ?? 20) * 1000);
  const belowStepGrams = Math.round((rounding?.belowStepKg ?? 0.5) * 1000);
  const atStepGrams = Math.round((rounding?.atThresholdStepKg ?? 1) * 1000);
  const aboveStepGrams = Math.round((rounding?.aboveStepKg ?? 1) * 1000);

  if (weightGrams <= 0) return 0;
  const stepGrams = weightGrams < thresholdGrams
    ? belowStepGrams
    : weightGrams === thresholdGrams
      ? atStepGrams
      : aboveStepGrams;

  if (stepGrams <= 0) return weightGrams;
  return Math.ceil(weightGrams / stepGrams) * stepGrams;
}

/**
 * Compute volumetric weight in grams: ceil((L * W * H * 1000) / divisor).
 * L, W, H are parsed in millimetres (1 decimal cm) -> exact integer math.
 */
export function calculateVolumetricWeightGrams(dimensions, divisor) {
  if (!dimensions || !divisor || divisor <= 0) return null;
  const { lengthCm, widthCm, heightCm } = dimensions;
  const lMm = parseScaledDecimal(lengthCm, 1);
  const wMm = parseScaledDecimal(widthCm, 1);
  const hMm = parseScaledDecimal(heightCm, 1);
  if (!Number.isFinite(lMm) || !Number.isFinite(wMm) || !Number.isFinite(hMm)) return NaN;
  if (lMm <= 0 || wMm <= 0 || hMm <= 0) return NaN;
  // Convert mm^3 to cm^3 by dividing by 1000; multiply by 1000 for grams -> cancels cleanly!
  // volumetricGrams = ceil((lMm * wMm * hMm) / divisor)
  // Using BigInt avoids overflow for very large dimensions.
  const volumeMm3 = BigInt(lMm) * BigInt(wMm) * BigInt(hMm);
  const div = BigInt(Math.round(divisor));
  return Number((volumeMm3 + div - 1n) / div);
}

export function getPublicShippingConfig(config) {
  return {
    configured: Boolean(config.configured),
    currency: config.currency || 'INR',
    originCountries: (config.originCountries || []).filter((c) => c.enabled !== false),
    maxWeightKg: config.maxWeightKg ?? 70,
    hasVolumetricDivisor: typeof config.volumetricDivisor === 'number' && config.volumetricDivisor > 0,
    rounding: config.rounding,
    gst: {
      enabled: Boolean(config.gst?.enabled),
      ratePercent: config.gst?.ratePercent ?? 0,
      label: config.gst?.label || 'GST',
    },
    shipmentTypes: config.shipmentTypes || [],
    pincodeCountries: config.pincodeCountries || [],
    medicinePolicy: {
      requiresReview: Boolean(config.medicinePolicy?.requiresReview ?? true),
      allowInstantRate: Boolean(config.medicinePolicy?.allowInstantRate ?? false),
      maxWeightKg: config.medicinePolicy?.maxWeightKg ?? 1,
      maxSupplyMonths: config.medicinePolicy?.maxSupplyMonths ?? 3,
      notice: config.medicinePolicy?.notice || '',
    },
    availableServices: config.configured
      ? (config.services || []).map((svc) => ({ id: svc.id, name: svc.name }))
      : [],
  };
}

export function validateCalculationInput(input, config) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Invalid request payload.'] };
  }

  const originCountry = typeof input.originCountry === 'string' ? input.originCountry.trim().toUpperCase() : '';
  const enabledOrigins = (config.originCountries || []).filter((c) => c.enabled !== false).map((c) => c.code);
  if (!COUNTRY_CODE_RE.test(originCountry) || !enabledOrigins.includes(originCountry)) {
    errors.push('Select a supported origin country.');
  }

  const destinationCountry = typeof input.destinationCountry === 'string'
    ? input.destinationCountry.trim().toUpperCase()
    : '';
  if (!COUNTRY_CODE_RE.test(destinationCountry)) {
    errors.push('Select a valid destination country.');
  } else if (destinationCountry === originCountry) {
    errors.push('Destination country must be different from the origin country.');
  }

  const shipmentType = typeof input.shipmentType === 'string' ? input.shipmentType.trim() : '';
  const allowedTypes = config.shipmentTypes || [];
  if (!allowedTypes.includes(shipmentType)) {
    errors.push('Select a supported shipment type.');
  }

  const isMedicine = input.isMedicine === true || input.isMedicine === 'yes' || input.isMedicine === 'Yes';
  const maxAllowedKg = isMedicine
    ? Math.min(config.medicinePolicy?.maxWeightKg ?? 1, config.maxWeightKg ?? 70)
    : (config.maxWeightKg ?? 70);

  const actualWeightGrams = parseScaledDecimal(input.weightKg, 3);
  if (!Number.isFinite(actualWeightGrams) || actualWeightGrams <= 0) {
    errors.push('Enter a valid parcel weight greater than 0 kg.');
  } else if (actualWeightGrams > Math.round(maxAllowedKg * 1000)) {
    errors.push(
      isMedicine
        ? `Medicine consignments are capped at ${maxAllowedKg} kg per shipment. Contact Maya for guidance.`
        : `Maximum supported weight is ${maxAllowedKg} kg. Request a custom quote for heavier cargo.`,
    );
  }

  const rawDims = input.dimensions;
  let dimensions = null;
  if (rawDims && typeof rawDims === 'object') {
    const l = rawDims.lengthCm === '' || rawDims.lengthCm == null ? null : rawDims.lengthCm;
    const w = rawDims.widthCm === '' || rawDims.widthCm == null ? null : rawDims.widthCm;
    const h = rawDims.heightCm === '' || rawDims.heightCm == null ? null : rawDims.heightCm;
    const provided = [l, w, h].filter((v) => v !== null).length;
    if (provided > 0 && provided < 3) {
      errors.push('Enter length, width, and height together, or leave all three blank.');
    } else if (provided === 3) {
      const lMm = parseScaledDecimal(l, 1);
      const wMm = parseScaledDecimal(w, 1);
      const hMm = parseScaledDecimal(h, 1);
      if (!Number.isFinite(lMm) || !Number.isFinite(wMm) || !Number.isFinite(hMm) || lMm <= 0 || wMm <= 0 || hMm <= 0) {
        errors.push('Dimensions must be positive numbers in centimetres.');
      } else {
        dimensions = { lengthCm: String(l).trim(), widthCm: String(w).trim(), heightCm: String(h).trim() };
      }
    }
  }

  const originPincode = typeof input.originPincode === 'string' ? input.originPincode.trim() : '';
  if (originPincode && !/^[1-9]\d{5}$/.test(originPincode)) {
    errors.push('Enter a valid 6-digit Indian origin PIN code, or leave it blank.');
  }

  const pickupLocation = typeof input.pickupLocation === 'string' ? input.pickupLocation.trim().slice(0, 120) : '';

  const destinationPincode = typeof input.destinationPincode === 'string' ? input.destinationPincode.trim() : '';
  if (destinationPincode && !PINCODE_RE.test(destinationPincode)) {
    errors.push('Enter a valid destination postal code.');
  }

  const serviceId = typeof input.serviceId === 'string' ? input.serviceId.trim() : '';

  if (errors.length > 0) return { valid: false, errors };

  return {
    valid: true,
    value: {
      originCountry,
      destinationCountry,
      shipmentType,
      isMedicine,
      actualWeightGrams,
      dimensions,
      originPincode,
      pickupLocation,
      destinationPincode,
      serviceId,
    },
  };
}

function findZoneForDestination(config, destinationCountry, destinationPincode) {
  const zones = config.zones || {};
  for (const [zoneId, zone] of Object.entries(zones)) {
    if (!zone) continue;
    const countries = Array.isArray(zone.countries) ? zone.countries.map((c) => c.toUpperCase()) : [];
    if (!countries.includes(destinationCountry)) continue;
    if (Array.isArray(zone.postalPrefixes) && zone.postalPrefixes.length > 0) {
      if (!destinationPincode) continue;
      if (!zone.postalPrefixes.some((prefix) => destinationPincode.toUpperCase().startsWith(String(prefix).toUpperCase()))) {
        continue;
      }
    }
    return zoneId;
  }
  return null;
}

function computeBaseChargePaise(pricing, chargeableGrams) {
  if (!pricing) return null;
  if (pricing.mode === 'slab' && Array.isArray(pricing.slabs)) {
    const slab = pricing.slabs.find((item) => {
      const minG = Math.round((item.minKg ?? 0) * 1000);
      const maxG = Math.round((item.maxKg ?? 0) * 1000);
      return chargeableGrams >= minG && chargeableGrams <= maxG;
    });
    if (!slab || typeof slab.amount !== 'number') return null;
    return Math.round(slab.amount * 100);
  }
  if (pricing.mode === 'base_plus_per_kg') {
    const baseWeightG = Math.round((pricing.baseWeightKg ?? 0) * 1000);
    const stepG = Math.round((pricing.stepKg ?? 1) * 1000);
    const basePaise = Math.round((pricing.baseAmount ?? 0) * 100);
    const perStepPaise = Math.round((pricing.perStepAmount ?? 0) * 100);
    if (stepG <= 0) return null;
    if (chargeableGrams <= baseWeightG) return basePaise;
    const extraSteps = Math.ceil((chargeableGrams - baseWeightG) / stepG);
    return basePaise + extraSteps * perStepPaise;
  }
  return null;
}

function computeAdditionalChargesPaise(charges, shippingPaise) {
  if (!Array.isArray(charges) || charges.length === 0) return { totalPaise: 0, breakdown: [] };
  let totalPaise = 0;
  const breakdown = [];
  for (const item of charges) {
    if (!item || typeof item.amount !== 'number') continue;
    let paise = 0;
    if (item.type === 'flat') {
      paise = Math.round(item.amount * 100);
    } else if (item.type === 'percent') {
      const bps = Math.round(item.amount * 100);
      paise = roundHalfUp(shippingPaise * bps, 10000);
    }
    if (paise > 0) {
      totalPaise += paise;
      breakdown.push({ id: item.id, label: item.label, amount: paiseToAmount(paise) });
    }
  }
  return { totalPaise, breakdown };
}

/**
 * Pure server-side shipping calculation engine.
 * Never trusts client-submitted prices, tax percentages, or divisors.
 */
export function calculateShippingRates(input, config) {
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
  const baseDivisor = typeof config.volumetricDivisor === 'number' && config.volumetricDivisor > 0
    ? config.volumetricDivisor
    : null;

  const medicineRequiresReview = req.isMedicine && Boolean(config.medicinePolicy?.requiresReview ?? true);
  const medicineBlocksInstant = req.isMedicine && !Boolean(config.medicinePolicy?.allowInstantRate ?? false);

  const summary = {
    originCountry: req.originCountry,
    destinationCountry: req.destinationCountry,
    shipmentType: req.shipmentType,
    isMedicine: req.isMedicine,
    actualWeightKg: Number(gramsToKgString(req.actualWeightGrams)),
    dimensions: req.dimensions,
    originPincode: req.originPincode || null,
    pickupLocation: req.pickupLocation || null,
    destinationPincode: req.destinationPincode || null,
    volumetricDivisorConfigured: Boolean(baseDivisor),
    medicineNotice: req.isMedicine ? (config.medicinePolicy?.notice || '') : null,
  };

  if (!config.configured || !Array.isArray(config.services) || config.services.length === 0) {
    return {
      status: 'rates_unavailable',
      reason: medicineBlocksInstant
        ? 'medicine_review_required'
        : 'pricing_not_configured',
      message: medicineBlocksInstant
        ? 'Medicine consignments require staff review before pricing and acceptance. Request a personalised quote.'
        : 'Rates are currently unavailable for this route. Request a personalised quote.',
      currency,
      summary,
      rates: [],
    };
  }

  if (medicineBlocksInstant) {
    return {
      status: 'rates_unavailable',
      reason: 'medicine_review_required',
      message: 'Medicine consignments require staff review before pricing and acceptance. Request a personalised quote.',
      currency,
      summary,
      rates: [],
    };
  }

  const zoneId = findZoneForDestination(config, req.destinationCountry, req.destinationPincode);
  if (!zoneId) {
    return {
      status: 'rates_unavailable',
      reason: 'route_not_covered',
      message: 'Rates are currently unavailable for this route. Request a personalised quote.',
      currency,
      summary,
      rates: [],
    };
  }

  const gstEnabled = Boolean(config.gst?.enabled);
  const gstBps = gstEnabled ? Math.round((config.gst?.ratePercent ?? 0) * 100) : 0;
  const gstLabel = config.gst?.label || 'GST';

  const candidates = req.serviceId
    ? config.services.filter((svc) => svc.id === req.serviceId)
    : config.services;

  const rates = [];
  for (const service of candidates) {
    if (!service) continue;
    if (Array.isArray(service.shipmentTypes) && !service.shipmentTypes.includes(req.shipmentType)) continue;
    if (req.isMedicine && service.supportsMedicine === false) continue;

    const divisor = typeof service.volumetricDivisor === 'number' && service.volumetricDivisor > 0
      ? service.volumetricDivisor
      : baseDivisor;
    const volumetricGrams = req.dimensions && divisor
      ? calculateVolumetricWeightGrams(req.dimensions, divisor)
      : null;
    if (Number.isNaN(volumetricGrams)) continue;

    const rawChargeableGrams = volumetricGrams !== null
      ? Math.max(req.actualWeightGrams, volumetricGrams)
      : req.actualWeightGrams;
    const chargeableGrams = roundChargeableWeightGrams(rawChargeableGrams, service.rounding || config.rounding);

    const zonePricing = service.rates?.[zoneId]?.[req.shipmentType]
      ?? service.rates?.[zoneId]?.default
      ?? null;
    const shippingPaise = computeBaseChargePaise(zonePricing, chargeableGrams);
    if (shippingPaise === null) continue;

    const allCharges = [
      ...(config.additionalCharges || []),
      ...(service.additionalCharges || []),
    ];
    const { totalPaise: additionalPaise, breakdown: additionalBreakdown } = computeAdditionalChargesPaise(allCharges, shippingPaise);
    const taxablePaise = shippingPaise + additionalPaise;
    const gstPaise = gstEnabled ? roundHalfUp(taxablePaise * gstBps, 10000) : 0;
    const totalPaise = taxablePaise + gstPaise;
    const perKgPaise = chargeableGrams > 0 ? roundHalfUp(totalPaise * 1000, chargeableGrams) : 0;

    rates.push({
      serviceId: service.id,
      serviceName: service.name,
      expectedTat: service.expectedTat || 'Confirmed on booking',
      actualWeightKg: Number(gramsToKgString(req.actualWeightGrams)),
      volumetricWeightKg: volumetricGrams !== null ? Number(gramsToKgString(volumetricGrams)) : null,
      volumetricDivisor: divisor,
      chargeableWeightKg: Number(gramsToKgString(chargeableGrams)),
      shippingCharges: paiseToAmount(shippingPaise),
      additionalCharges: paiseToAmount(additionalPaise),
      additionalChargesBreakdown: additionalBreakdown,
      gstEnabled,
      gstLabel,
      gstRatePercent: gstEnabled ? config.gst.ratePercent : 0,
      gstAmount: paiseToAmount(gstPaise),
      pricePerKg: paiseToAmount(perKgPaise),
      totalCharges: paiseToAmount(totalPaise),
      formattedTotal: formatPaise(totalPaise, currency),
      currency,
      requiresReview: medicineRequiresReview,
    });
  }

  rates.sort((a, b) => a.shippingCharges - b.shippingCharges);

  if (rates.length === 0) {
    return {
      status: 'rates_unavailable',
      reason: 'no_matching_service',
      message: 'Rates are currently unavailable for this route. Request a personalised quote.',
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
