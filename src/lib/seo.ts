import { shopLocation } from './shop-location';

export const CANONICAL_SITE_URL = 'https://mayalogistics.in';

export const BUSINESS_INFO = {
  name: shopLocation.name,
  url: `${CANONICAL_SITE_URL}/`,
  logo: `${CANONICAL_SITE_URL}/media/maya-logo.webp`,
  telephone: '+91 91873 07510',
  email: 'mayalogisticsin@gmail.com',
  streetAddress: `${shopLocation.street}, ${shopLocation.landmark}`,
  addressLocality: 'Mangaluru',
  addressRegion: 'Karnataka',
  postalCode: '575002',
  addressCountry: 'IN',
  latitude: 12.869408,
  longitude: 74.8587999,
  sameAs: [
    'https://www.instagram.com/maya_logistics_mangaluru/',
    'https://www.youtube.com/@mayalogistics-q5f',
    'https://x.com/MayaLogistec',
    'https://share.google/VByEXdMIpKqIt8Zo0',
  ],
};

/**
 * Normalize a page path to a canonical production URL on https://mayalogistics.in/.
 */
export function buildCanonicalUrl(pathname: string): string {
  const clean = (pathname || '/').split('?')[0].split('#')[0];
  if (clean === '/' || clean === '') return `${CANONICAL_SITE_URL}/`;
  const withLeading = clean.startsWith('/') ? clean : `/${clean}`;
  const withTrailing = withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  return `${CANONICAL_SITE_URL}${withTrailing}`;
}

export function buildOrganizationSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': ['Organization', 'LocalBusiness'],
    '@id': `${CANONICAL_SITE_URL}/#organization`,
    name: BUSINESS_INFO.name,
    url: BUSINESS_INFO.url,
    logo: BUSINESS_INFO.logo,
    image: BUSINESS_INFO.logo,
    telephone: BUSINESS_INFO.telephone,
    email: BUSINESS_INFO.email,
    hasMap: shopLocation.directionsUrl,
    address: {
      '@type': 'PostalAddress',
      streetAddress: BUSINESS_INFO.streetAddress,
      addressLocality: BUSINESS_INFO.addressLocality,
      addressRegion: BUSINESS_INFO.addressRegion,
      postalCode: BUSINESS_INFO.postalCode,
      addressCountry: BUSINESS_INFO.addressCountry,
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: BUSINESS_INFO.latitude,
      longitude: BUSINESS_INFO.longitude,
    },
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: BUSINESS_INFO.telephone,
      email: BUSINESS_INFO.email,
      contactType: 'customer service',
      areaServed: 'IN',
    },
    sameAs: BUSINESS_INFO.sameAs,
  };
}

export function buildWebsiteSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${CANONICAL_SITE_URL}/#website`,
    name: BUSINESS_INFO.name,
    url: BUSINESS_INFO.url,
    publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
    inLanguage: 'en-IN',
  };
}

export function buildWebPageSchema({
  name,
  description,
  pathname,
}: {
  name: string;
  description: string;
  pathname: string;
}): Record<string, unknown> {
  const url = buildCanonicalUrl(pathname);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name,
    description,
    inLanguage: 'en-IN',
    isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
    about: { '@id': `${CANONICAL_SITE_URL}/#organization` },
  };
}

export function buildBreadcrumbSchema(
  items: { name: string; pathname: string }[],
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.pathname),
    })),
  };
}

export function buildHomeServicesSchema(): Record<string, unknown> {
  const services = [
    {
      name: 'Domestic Courier Service',
      serviceType: 'Domestic Courier',
      description: 'Parcel and document delivery across India from Mangalore for personal and business shipments.',
      url: `${CANONICAL_SITE_URL}/services/#domestic`,
    },
    {
      name: 'International Courier & Freight',
      serviceType: 'International Courier',
      description: 'International courier imports and exports from Mangalore to 220+ countries with tracking and packing support.',
      url: `${CANONICAL_SITE_URL}/services/#international`,
    },
    {
      name: 'Express Courier',
      serviceType: 'Express Courier',
      description: 'Time-sensitive document and parcel dispatch tailored to shipment priority and route availability.',
      url: `${CANONICAL_SITE_URL}/services/#express-courier`,
    },
    {
      name: 'Ocean Freight',
      serviceType: 'Ocean Freight',
      description: 'Sea freight support for heavier, bulk, and commercial international cargo shipments.',
      url: `${CANONICAL_SITE_URL}/services/#ocean-freight`,
    },
  ];
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: services.map((service, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      item: {
        '@type': 'Service',
        name: service.name,
        serviceType: service.serviceType,
        description: service.description,
        url: service.url,
        provider: { '@id': `${CANONICAL_SITE_URL}/#organization` },
      },
    })),
  };
}
