// netlify/functions/growth-stats.mjs
//
// Read only totals for the weekly growth report: /api/growth-stats
//   accounts    number of app accounts, and how many were created per day
//   linkTaps    totals per day written by ig-link.mjs
//
// Never returns names, email addresses or user ids. Needs the header x-growth-key;
// only the SHA-256 of that key is in this file, so the key itself is not public.
//
// Uses FIREBASE_SERVICE_ACCOUNT, the same variable as the Mollie functions.
import { createHash, timingSafeEqual } from 'node:crypto';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const KEY_SHA256 = '716f78c4b192b02a6e194271408ef5def6acd4e30130238460283a8f6cc25c93';

export function allowed(key) {
  const given = createHash('sha256').update(key || '').digest();
  return timingSafeEqual(given, Buffer.from(KEY_SHA256, 'hex'));
}

const day = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date(d));

export function summarize(users) {
  const newPerDay = {};
  let total = 0;
  for (const u of users) {
    if (!u.providerData || !u.providerData.length) continue; // anonymous sessions are not accounts
    total += 1;
    const d = day(u.metadata.creationTime);
    newPerDay[d] = (newPerDay[d] || 0) + 1;
  }
  return { total, newPerDay: Object.fromEntries(Object.entries(newPerDay).sort()) };
}

export default async function handler(req) {
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 });
  if (!allowed(req.headers.get('x-growth-key'))) return new Response('Not found', { status: 404 });
  try {
    if (!getApps().length) {
      initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
    }
    const users = [];
    let pageToken;
    do {
      const page = await getAuth().listUsers(1000, pageToken);
      users.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken);
    const snap = await getFirestore().collection('growth_counts').get();
    const linkTaps = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    return Response.json({ accounts: summarize(users), linkTaps }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('growth-stats failed:', e.message);
    return new Response('Stats unavailable', { status: 500 });
  }
}

export const config = { path: '/api/growth-stats' };
