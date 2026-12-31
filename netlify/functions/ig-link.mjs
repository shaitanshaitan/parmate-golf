// netlify/functions/ig-link.mjs
//
// Short links for Instagram. Adds one to a daily total and sends the visitor on.
//   parmate.golf/ig            → Dutch home page       (bio link)
//   parmate.golf/ig-toernooi   → Dutch tournaments page
//
// Privacy: only a total per link per day is stored (Firestore: growth_counts/<date>).
// No cookie, IP address, device data or other visitor data is read into storage.
// Counting never holds up a visitor: the redirect is sent first, the total is saved after it.
//
// Uses FIREBASE_SERVICE_ACCOUNT, the same variable as the Mollie functions.
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const LINKS = { '/ig': ['bio', '/nl/'], '/ig-toernooi': ['tournament', '/nl/toernooien/'] };
const BOT = /bot|crawl|spider|preview|facebookexternalhit|facebookcatalog|meta-external|whatsapp|curl|python|headless/i;

export const amsterdamDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(d);
export const isPerson = (req) => req.method === 'GET' && !BOT.test(req.headers.get('user-agent') || 'bot');

function db() {
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  }
  return getFirestore();
}

async function count(name) {
  await db().collection('growth_counts').doc(amsterdamDay())
    .set({ [name]: FieldValue.increment(1) }, { merge: true });
}

export default async function handler(req, context, countFn = count) {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const [name, target] = LINKS[path] || LINKS['/ig'];
  if (isPerson(req)) {
    // Send the visitor on right away; Netlify keeps the function alive until the count is saved.
    const saving = countFn(name).catch((e) => console.error('Link not counted:', e.message));
    if (context && context.waitUntil) context.waitUntil(saving);
    else await saving;
  }
  return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

// Netlify reads this without running the file, so the paths must be written out literally.
export const config = { path: ['/ig', '/ig-toernooi'] };
