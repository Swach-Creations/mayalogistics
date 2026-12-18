const placeId = 'ChIJZRnB6f5bozsRm9JNgv0JpbY';
const coordinates = '12.869408,74.8587999';

export const shopLocation = {
  name: 'Maya Logistics',
  street: 'Kankanady Bypass Road',
  landmark: 'Opposite City Gold Alfa Center Building',
  city: 'Mangaluru, Karnataka 575002',
  // Google’s share embed for the exact business listing supplied by Maya.
  mapEmbedUrl: 'https://www.google.com/maps/embed?origin=mfe&pb=!1m4!3m2!1m1!4s13160936470477656731!6i17',
  directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coordinates)}&destination_place_id=${placeId}`,
};
