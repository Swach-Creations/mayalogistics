import options from '../../api/tracking-options.json';

export type CourierName = keyof typeof options.couriers;

export interface CourierInfo {
  readonly id: string;
  readonly name: CourierName;
  readonly logo: string;
  readonly width: number;
  readonly height: number;
  readonly detail: string;
}

export const couriers: readonly CourierInfo[] = [
  {
    id: 'dhl',
    name: 'DHL',
    logo: '/media/courier-logos/dhl.webp',
    width: 288,
    height: 63,
    detail: 'Track your DHL shipment using your waybill number.',
  },
  {
    id: 'fedex',
    name: 'FedEx',
    logo: '/media/courier-logos/fedex.webp',
    width: 288,
    height: 106,
    detail: 'Enter your FedEx tracking number.',
  },
  {
    id: 'ups',
    name: 'UPS',
    logo: '/media/courier-logos/ups.webp',
    width: 94,
    height: 112,
    detail: 'Enter your UPS tracking number.',
  },
  {
    id: 'dpd',
    name: 'DPD',
    logo: '/media/courier-logos/dpd.webp',
    width: 266,
    height: 112,
    detail: 'Track your DPD parcel on the official DPD site.',
  },
  {
    id: 'aramex',
    name: 'Aramex',
    logo: '/media/courier-logos/aramex.webp',
    width: 288,
    height: 47,
    detail: 'Enter your Aramex shipment number.',
  },
  {
    id: 'blue-dart',
    name: 'Blue Dart',
    logo: '/media/courier-logos/blue-dart.webp',
    width: 288,
    height: 44,
    detail: 'Track using your Blue Dart waybill number.',
  },
  {
    id: 'delhivery',
    name: 'Delhivery',
    logo: '/media/courier-logos/delhivery.webp',
    width: 288,
    height: 46,
    detail: 'Enter your Delhivery tracking ID.',
  },
  {
    id: 'india-post',
    name: 'India Post',
    logo: '/media/courier-logos/india-post.webp',
    width: 172,
    height: 112,
    detail: 'Select “Track your shipment status and delivery” on India Post.',
  },
  {
    id: 'dtdc',
    name: 'DTDC',
    logo: '/media/courier-logos/dtdc.webp',
    width: 288,
    height: 65,
    detail: 'Enter your DTDC tracking (AWB) number.',
  },
  {
    id: 'ekart',
    name: 'Ekart',
    logo: '/media/courier-logos/ekart.webp',
    width: 288,
    height: 91,
    detail: 'Enter your Ekart tracking ID.',
  },
] as const;

export const getCourierTrackingUrl = (name: CourierName): string => options.couriers[name];
