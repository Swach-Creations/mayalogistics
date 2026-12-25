import test from 'node:test';
import assert from 'node:assert/strict';
import productionRates from './shipping-rates.json' with { type: 'json' };
import {
  calculateShippingRates,
  calculateVolumetricWeightGrams,
  formatPaise,
  getPublicShippingConfig,
  parseScaledDecimal,
  roundChargeableWeightGrams,
  validateCalculationInput,
} from './shipping-calculator.mjs';

// TEST-ONLY FIXTURE — NOT REAL OR APPROVED MAYA LOGISTICS PRICING.
const testOnlyConfig = {
  schemaVersion: 1,
  configured: true,
  currency: 'INR',
  originCountries: [{ code: 'IN', name: 'India', enabled: true }],
  maxWeightKg: 70,
  volumetricDivisor: 5000,
  rounding: {
    belowThresholdKg: 20,
    belowStepKg: 0.5,
    atThresholdStepKg: 1,
    aboveStepKg: 1,
  },
  gst: {
    enabled: true,
    ratePercent: 18,
    label: 'GST',
  },
  shipmentTypes: ['Non-Documents', 'Documents', 'Commercial Shipment'],
  pincodeCountries: ['AU', 'NZ'],
  medicinePolicy: {
    requiresReview: true,
    allowInstantRate: false,
    maxWeightKg: 1,
    maxSupplyMonths: 3,
    notice: 'Test medicine policy notice.',
  },
  additionalCharges: [
    { id: 'fuel', label: 'Fuel Surcharge (Test)', type: 'percent', amount: 10 },
    { id: 'handling', label: 'Handling Fee (Test)', type: 'flat', amount: 100 },
  ],
  zones: {
    zone_a: { countries: ['US', 'CA'] },
    zone_au_metro: { countries: ['AU'], postalPrefixes: ['2', '3'] },
  },
  services: [
    {
      id: 'express_test',
      name: 'Express (Test Fixture)',
      expectedTat: 'Test ETA',
      shipmentTypes: ['Non-Documents', 'Documents', 'Commercial Shipment'],
      supportsMedicine: false,
      rates: {
        zone_a: {
          Documents: {
            mode: 'slab',
            slabs: [
              { minKg: 0.5, maxKg: 0.5, amount: 1000 },
              { minKg: 1, maxKg: 1, amount: 1500 },
            ],
          },
          'Non-Documents': {
            mode: 'base_plus_per_kg',
            baseWeightKg: 0.5,
            baseAmount: 1000,
            stepKg: 0.5,
            perStepAmount: 300,
          },
        },
        zone_au_metro: {
          'Non-Documents': {
            mode: 'base_plus_per_kg',
            baseWeightKg: 1,
            baseAmount: 1200,
            stepKg: 1,
            perStepAmount: 500,
          },
        },
      },
    },
    {
      id: 'economy_test',
      name: 'Economy (Test Fixture)',
      expectedTat: 'Test ETA',
      shipmentTypes: ['Non-Documents', 'Commercial Shipment'],
      supportsMedicine: false,
      volumetricDivisor: 6000,
      rates: {
        zone_a: {
          'Non-Documents': {
            mode: 'base_plus_per_kg',
            baseWeightKg: 1,
            baseAmount: 800,
            stepKg: 1,
            perStepAmount: 400,
          },
        },
      },
    },
  ],
};

test('production shipping-rates.json stays unconfigured and never fabricates rates', () => {
  assert.equal(productionRates.configured, false);
  assert.equal(productionRates.services.length, 0);
  assert.equal(productionRates.volumetricDivisor, null);
  assert.equal(productionRates.gst.enabled, false);

  const publicCfg = getPublicShippingConfig(productionRates);
  assert.equal(publicCfg.configured, false);
  assert.equal(publicCfg.availableServices.length, 0);

  const result = calculateShippingRates(
    {
      originCountry: 'IN',
      destinationCountry: 'US',
      shipmentType: 'Non-Documents',
      isMedicine: false,
      weightKg: '2',
    },
    productionRates,
  );
  assert.equal(result.status, 'rates_unavailable');
  assert.equal(result.rates.length, 0);
  assert.match(result.message, /Rates are currently unavailable/i);
});

test('parseScaledDecimal handles exact decimal strings without float drift', () => {
  assert.equal(parseScaledDecimal('0.5', 3), 500);
  assert.equal(parseScaledDecimal('19.51', 3), 19510);
  assert.equal(parseScaledDecimal('20', 3), 20000);
  assert.equal(parseScaledDecimal('1.15', 3), 1150);
  assert.ok(Number.isNaN(parseScaledDecimal('-1', 3)));
  assert.ok(Number.isNaN(parseScaledDecimal('abc', 3)));
});

test('roundChargeableWeightGrams rounds correctly below, at, and above 20 kg threshold', () => {
  const rules = testOnlyConfig.rounding;
  assert.equal(roundChargeableWeightGrams(100, rules), 500);
  assert.equal(roundChargeableWeightGrams(500, rules), 500);
  assert.equal(roundChargeableWeightGrams(510, rules), 1000);
  assert.equal(roundChargeableWeightGrams(19500, rules), 19500);
  assert.equal(roundChargeableWeightGrams(19510, rules), 20000);
  assert.equal(roundChargeableWeightGrams(20000, rules), 20000);
  assert.equal(roundChargeableWeightGrams(20010, rules), 21000);
  assert.equal(roundChargeableWeightGrams(20500, rules), 21000);

  // Explicit boundary rule: at 20 kg when step is 2 kg it stays 20; at 20.1 kg with 1 kg step -> 21.
  assert.equal(
    roundChargeableWeightGrams(20000, { belowThresholdKg: 20, belowStepKg: 0.5, atThresholdStepKg: 2, aboveStepKg: 1 }),
    20000,
  );
  // At 20 kg when belowThreshold is 20 and atThresholdStepKg is 3 -> rounds up to 21 kg
  assert.equal(
    roundChargeableWeightGrams(20000, { belowThresholdKg: 20, belowStepKg: 0.5, atThresholdStepKg: 3, aboveStepKg: 1 }),
    21000,
  );
});

test('calculateVolumetricWeightGrams computes ceil((L*W*H)/divisor) in exact grams', () => {
  assert.equal(calculateVolumetricWeightGrams({ lengthCm: '50', widthCm: '40', heightCm: '30' }, 5000), 12000);
  assert.equal(calculateVolumetricWeightGrams({ lengthCm: '30', widthCm: '30', heightCm: '30' }, 5000), 5400);
  assert.equal(calculateVolumetricWeightGrams({ lengthCm: '50', widthCm: '40', heightCm: '30' }, 6000), 10000);
  assert.equal(calculateVolumetricWeightGrams({ lengthCm: '10.5', widthCm: '10', heightCm: '10' }, 5000), 210);
});

test('validateCalculationInput rejects invalid weights, partial dimensions, and same origin/dest', () => {
  assert.equal(
    validateCalculationInput({ originCountry: 'IN', destinationCountry: 'IN', shipmentType: 'Non-Documents', weightKg: '1' }, testOnlyConfig).valid,
    false,
  );
  assert.equal(
    validateCalculationInput({ originCountry: 'IN', destinationCountry: 'US', shipmentType: 'Non-Documents', weightKg: '0' }, testOnlyConfig).valid,
    false,
  );
  assert.equal(
    validateCalculationInput({ originCountry: 'IN', destinationCountry: 'US', shipmentType: 'Non-Documents', weightKg: '71' }, testOnlyConfig).valid,
    false,
  );
  assert.equal(
    validateCalculationInput({
      originCountry: 'IN',
      destinationCountry: 'US',
      shipmentType: 'Non-Documents',
      weightKg: '2',
      dimensions: { lengthCm: '10', widthCm: '', heightCm: '10' },
    }, testOnlyConfig).valid,
    false,
  );
  assert.equal(
    validateCalculationInput({
      originCountry: 'IN',
      destinationCountry: 'US',
      shipmentType: 'Non-Documents',
      isMedicine: true,
      weightKg: '1.5',
    }, testOnlyConfig).valid,
    false,
  );
});

test('calculateShippingRates applies actual vs volumetric, per-service divisor, rounding, surcharges, and GST', () => {
  // Actual 2 kg, dimensions 50x40x30 -> Express (div 5000) = 12 kg; Economy (div 6000) = 10 kg
  const result = calculateShippingRates(
    {
      originCountry: 'IN',
      destinationCountry: 'US',
      shipmentType: 'Non-Documents',
      isMedicine: false,
      weightKg: '2',
      dimensions: { lengthCm: '50', widthCm: '40', heightCm: '30' },
    },
    testOnlyConfig,
  );
  assert.equal(result.status, 'ok');
  assert.equal(result.rates.length, 2);

  const economy = result.rates.find((r) => r.serviceId === 'economy_test');
  const express = result.rates.find((r) => r.serviceId === 'express_test');

  // Economy: chargeable 10 kg -> 800 + 9*400 = 4400; fuel 10% = 440; handling = 100 -> taxable 4940; GST 18% = 889.20 -> total 5829.20
  assert.equal(economy.chargeableWeightKg, 10);
  assert.equal(economy.shippingCharges, 4400);
  assert.equal(economy.additionalCharges, 540);
  assert.equal(economy.gstAmount, 889.2);
  assert.equal(economy.totalCharges, 5829.2);
  assert.equal(economy.pricePerKg, 582.92);

  // Express: chargeable 12 kg -> 1000 + 23*300 = 7900; fuel 10% = 790; handling = 100 -> taxable 8790; GST 18% = 1582.20 -> total 10372.20
  assert.equal(express.chargeableWeightKg, 12);
  assert.equal(express.shippingCharges, 7900);
  assert.equal(express.additionalCharges, 890);
  assert.equal(express.gstAmount, 1582.2);
  assert.equal(express.totalCharges, 10372.2);
});

test('calculateShippingRates supports slab pricing, postal zones, GST off, and medicine review gate', () => {
  const slabRes = calculateShippingRates(
    { originCountry: 'IN', destinationCountry: 'US', shipmentType: 'Documents', weightKg: '0.3' },
    testOnlyConfig,
  );
  assert.equal(slabRes.status, 'ok');
  assert.equal(slabRes.rates.length, 1);
  assert.equal(slabRes.rates[0].chargeableWeightKg, 0.5);
  assert.equal(slabRes.rates[0].shippingCharges, 1000);

  const medRes = calculateShippingRates(
    { originCountry: 'IN', destinationCountry: 'US', shipmentType: 'Non-Documents', isMedicine: true, weightKg: '0.5' },
    testOnlyConfig,
  );
  assert.equal(medRes.status, 'rates_unavailable');
  assert.equal(medRes.reason, 'medicine_review_required');

  const noZoneRes = calculateShippingRates(
    { originCountry: 'IN', destinationCountry: 'AU', shipmentType: 'Non-Documents', weightKg: '2', destinationPincode: '6000' },
    testOnlyConfig,
  );
  assert.equal(noZoneRes.status, 'rates_unavailable');

  const auMetroRes = calculateShippingRates(
    { originCountry: 'IN', destinationCountry: 'AU', shipmentType: 'Non-Documents', weightKg: '2', destinationPincode: '2000' },
    { ...testOnlyConfig, gst: { enabled: false, ratePercent: 18, label: 'GST' } },
  );
  assert.equal(auMetroRes.status, 'ok');
  assert.equal(auMetroRes.rates[0].gstAmount, 0);
  assert.equal(auMetroRes.rates[0].gstEnabled, false);

  assert.equal(formatPaise(582920, 'INR'), '₹5,829.20');
});

test('ignores any client-submitted price or tax fields', () => {
  const res = calculateShippingRates(
    {
      originCountry: 'IN',
      destinationCountry: 'US',
      shipmentType: 'Documents',
      weightKg: '0.5',
      shippingCharges: 1,
      totalCharges: 1,
      gstAmount: 0,
      volumetricDivisor: 99999,
    },
    testOnlyConfig,
  );
  assert.equal(res.status, 'ok');
  assert.equal(res.rates[0].shippingCharges, 1000);
});
