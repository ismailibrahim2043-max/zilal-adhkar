const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TOPIC = process.env.NTFY_TOPIC || 'zilal-adhkar-9x4kq7m2';
const SERVER = process.env.NTFY_SERVER || 'https://ntfy.sh';
const APP_URL = 'https://ismailibrahim2043-max.github.io/zilal-adhkar/';
const LAT = 30.0131;
const LON = 31.2089;

function loadAdhan() {
  const src = fs.readFileSync(path.join(ROOT, 'adhan.js'), 'utf8');
  (0, eval)(src);
  const A = globalThis.Adhan;
  if (!A) throw new Error('adhan library did not load');
  return A;
}

async function main() {
  const now = new Date();
  const A = loadAdhan();
  const coords = new A.Coordinates(LAT, LON);
  const params = A.CalculationMethod.Egyptian();
  params.madhab = A.Madhab.Shafi;
  const pt = new A.PrayerTimes(coords, now, params);

  const fajr = pt.fajr;
  const isha = pt.isha;

  if (!(now >= fajr && now <= isha)) {
    console.log(`outside window (fajr ${fajr.toISOString()}, isha ${isha.toISOString()}, now ${now.toISOString()})`);
    return;
  }

  const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'notify.json'), 'utf8'));
  const slot = Math.floor((now.getTime() - fajr.getTime()) / 300000);
  const text = list[slot % list.length];

  const res = await fetch(`${SERVER}/${TOPIC}`, {
    method: 'POST',
    headers: {
      Title: 'Zilal',
      'X-Click': APP_URL,
      'X-Tags': 'praying_hands'
    },
    body: text
  });

  if (!res.ok) {
    console.error('publish failed', res.status, await res.text());
    process.exit(1);
  }
  console.log(`sent slot ${slot}: ${text}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
