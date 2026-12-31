const INDEXNOW_KEY = 'deade27720d85623f871186376781514';
const HOST = 'mayalogistics.in';
const URL_LIST = [
  'https://mayalogistics.in/',
  'https://mayalogistics.in/services/',
  'https://mayalogistics.in/price/',
  'https://mayalogistics.in/request-quote/',
  'https://mayalogistics.in/request-pickup/',
  'https://mayalogistics.in/track/',
  'https://mayalogistics.in/company/',
  'https://mayalogistics.in/faqs/',
  'https://mayalogistics.in/shipping-rules/',
  'https://mayalogistics.in/contact/',
];

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: `https://${HOST}/${INDEXNOW_KEY}.txt`,
    urlList: URL_LIST,
  }),
});

console.log(`IndexNow response: HTTP ${res.status}`);
const text = await res.text();
if (text) console.log(text);
if (!res.ok) process.exit(1);
