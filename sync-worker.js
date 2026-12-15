import { DurableObject } from 'cloudflare:workers';
import { validSyncRecords } from './public/sync-data.js';
import { handleVoiceDevice, handleVoiceStorage } from './voice-connector.js';

const cookieName = '__Host-kathy_sync';
const idPattern = /^[a-f0-9]{32}$/;
const secretPattern = /^[a-f0-9]{64}$/;
const maxBytes = 4 * 1024 * 1024;
const pairLifetime = 15 * 60 * 1000;
const sessionLifetime = 365 * 24 * 60 * 60;
const encoder = new TextEncoder();
const calendarLimit = 10;
const calendarPath = /^\/calendar\/ical\/(?:[A-Za-z0-9_.+@=-]|%[0-9a-fA-F]{2})+\/private-[a-zA-Z0-9_-]+\/basic\.ics$/;
const validCalendar = item => item && (item.id === 'original' || idPattern.test(item.id)) &&
  typeof item.name === 'string' && item.name.length > 0 && item.name.length <= 80 &&
  typeof item.path === 'string' && item.path.length <= 1024 && calendarPath.test(item.path);
const decoder = new TextDecoder();

function reply(value, status = 200, cookies) {
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
  if (cookies) headers['Set-Cookie'] = cookies;
  return Response.json(value, { status, headers });
}

const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const random = length => hex(crypto.getRandomValues(new Uint8Array(length)));
const hash = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));

function secureEqual(a, b) {
  if (typeof b !== 'string' || a.length !== b.length) return false;
  let different = 0;
  for (let i = 0; i < a.length; i++) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}

function deviceCookie(space, device, secret) {
  return cookieName + '=' + [space, device, secret].join('.') + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + sessionLifetime;
}

function readSession(request) {
  const token = (request.headers.get('Cookie') || '').split(/;\s*/)
    .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  const [space, device, secret, ...extra] = token?.split('.') || [];
  return idPattern.test(space) && idPattern.test(device) && secretPattern.test(secret) && !extra.length
    ? { space, device, secret } : undefined;
}

async function boundedJSON(request, limit = maxBytes) {
  if (!request.body || Number(request.headers.get('Content-Length')) > limit) throw new Error('Request too large.');
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error('Request too large.');
    }
    parts.push(value);
  }
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    buffer.set(part, offset);
    offset += part.byteLength;
  }
  return JSON.parse(decoder.decode(buffer));
}

export async function handlePrivateSync(request, env, origin) {
  const url = new URL(request.url);
  const action = url.pathname.slice('/api/sync/'.length);
  if (url.origin !== origin || (request.method !== 'GET' && request.headers.get('Origin') !== origin)) {
    return reply({ error: 'Open Kathy HQ at its usual address to use sync.' }, 403);
  }
  const expectedMethods = { start: 'POST', join: 'POST', invite: 'POST', state: 'GET', save: 'PUT' };
  if (!Object.hasOwn(expectedMethods, action) || expectedMethods[action] !== request.method) return reply({ error: 'Unknown sync action.' }, 404);
  if (!env.PRIVATE_SYNC) return reply({ error: 'Private sync is temporarily unavailable.' }, 503);
  if ((action === 'start' || action === 'join') && env.SYNC_SETUP_LIMIT) {
    const { success } = await env.SYNC_SETUP_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'setup' });
    if (!success) return reply({ error: 'Too many setup attempts. Try again in a minute.' }, 429);
  }

  const session = readSession(request);
  let space = session?.space;
  let data;
  if (action === 'join') {
    try { data = await boundedJSON(request, 1024); } catch { return reply({ error: 'This pairing link is invalid.' }, 400); }
    if (!idPattern.test(data?.space) || !secretPattern.test(data?.code)) return reply({ error: 'This pairing link is invalid.' }, 400);
    if (session && session.space !== data.space && session.space !== data.previousSpace) {
      return reply({ error: 'This browser is already linked to a different Kathy HQ space. Confirm that you want to combine saved entries.' }, 409);
    }
    space = data.space;
  } else if (action === 'start') {
    if (session) return reply({ error: 'This browser is already linked.' }, 409);
    space = random(16);
  } else if (!session) {
    return reply({ error: 'This browser is not linked.' }, 401);
  }
  if (action === 'save' && Number(request.headers.get('Content-Length')) > maxBytes) {
    return reply({ error: 'This set of entries is too large to sync.' }, 413);
  }

  // The object is reachable only through this Worker. Rebuild the internal request so
  // client-supplied headers cannot impersonate a paired device or choose an object.
  const internal = new URL('https://sync.internal/' + action);
  const since = url.searchParams.get('since');
  if (since !== null) internal.searchParams.set('since', since);
  const headers = { 'x-kathy-space': space, 'x-kathy-sync-version': request.headers.get('x-kathy-sync-version') || '1' };
  if (session) {
    headers['x-kathy-device'] = session.device;
    headers['x-kathy-secret'] = session.secret;
  }
  const body = data ? JSON.stringify(data) : action === 'save' ? request.body : undefined;
  try {
    return await env.PRIVATE_SYNC.getByName(space).fetch(internal, { method: request.method, headers, body });
  } catch {
    return reply({ error: 'Private sync is temporarily unavailable. This device keeps your changes.' }, 503);
  }
}

// A paired device can use the same private Google Calendar feeds as its other devices.
// All feed URLs remain server-side; /api/google-calendar/feed only returns names and IDs.
export async function sharedCalendarConnections(request, env, action, payload = {}) {
  const session = readSession(request);
  if (!session) return null; // Existing unpaired browsers keep their own calendar cookies.
  if (!env.PRIVATE_SYNC) throw Object.assign(new Error('Private sync is unavailable.'), { status: 503 });
  const headers = {
    'Content-Type': 'application/json',
    'x-kathy-space': session.space,
    'x-kathy-device': session.device,
    'x-kathy-secret': session.secret,
  };
  let response;
  try {
    response = await env.PRIVATE_SYNC.getByName(session.space).fetch('https://sync.internal/calendar-store', {
      method: 'POST', headers, body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw Object.assign(new Error('Calendar sync is temporarily unavailable.'), { status: 503 });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Calendar sync could not load.'), { status: response.status });
  return data;
}

export class PrivateSync extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, digest TEXT NOT NULL, expires INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, invite TEXT, valid_until INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS chunks (part INTEGER PRIMARY KEY, bytes BLOB NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS calendar_feeds (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS calendar_imports (device TEXT PRIMARY KEY)');
  }

  metadata() {
    return this.sql.exec('SELECT revision, invite, valid_until FROM metadata WHERE id = 1').toArray()[0];
  }

  async attach(space, invite) {
    const now = Date.now();
    const device = random(16);
    const secret = random(32);
    const [digest, inviteDigest] = await Promise.all([hash(secret), invite && hash(invite)]);
    return this.storage.transactionSync(() => {
      const meta = this.metadata();
      if (invite ? !meta || meta.valid_until < now || !secureEqual(inviteDigest, meta.invite) : Boolean(meta)) {
        return reply({ error: invite ? 'This pairing link was used or has expired. Make a new one on the first device.' : 'This space already exists.' }, 409);
      }
      if (invite) this.sql.exec('UPDATE metadata SET invite = NULL, valid_until = NULL WHERE id = 1');
      else this.sql.exec('INSERT INTO metadata (id, revision) VALUES (1, 0)');
      this.sql.exec('DELETE FROM devices WHERE expires < ?', now);
      this.sql.exec('INSERT INTO devices (id, digest, expires) VALUES (?, ?, ?)', device, digest, now + sessionLifetime * 1000);
      return reply({ space }, 200, deviceCookie(space, device, secret));
    });
  }

  readData() {
    const parts = this.sql.exec('SELECT bytes FROM chunks ORDER BY part').toArray();
    if (!parts.length) return { records: [], differences: [] };
    const buffer = new Uint8Array(parts.reduce((size, row) => size + row.bytes.byteLength, 0));
    let offset = 0;
    for (const { bytes } of parts) {
      buffer.set(new Uint8Array(bytes), offset);
      offset += bytes.byteLength;
    }
    return JSON.parse(decoder.decode(buffer));
  }

  async fetch(request) {
    const url = new URL(request.url);
    const action = url.pathname.slice(1);
    const space = request.headers.get('x-kathy-space');
    if (action === 'start') return this.attach(space);
    if (action === 'join') return this.attach(space, (await request.json()).code);
    if (['voice-exchange','voice-refresh','voice-revoke-token','voice-rpc'].includes(action)) return handleVoiceStorage(this, request, action);

    const deviceId = request.headers.get('x-kathy-device');
    const secret = request.headers.get('x-kathy-secret');
    if (!secret) return reply({ error: 'This browser is not linked.' }, 401);
    const digest = await hash(secret);
    const device = this.sql.exec('SELECT digest, expires FROM devices WHERE id = ?', deviceId).toArray()[0];
    if (!device || device.expires <= Date.now() || !secureEqual(digest, device.digest)) {
      return reply({ error: 'This browser needs to be linked again.' }, 401);
    }

    if (['voice-authorize','voice-revoke-device'].includes(action)) return handleVoiceDevice(this, request, action);

    if (action === 'calendar-store') {
      let input;
      try { input = await boundedJSON(request, 16384); }
      catch { return reply({ error: 'Could not read the calendar request.' }, 400); }

      if (input?.action === 'list') {
        // Import browser-only calendar cookies once per device. After that, the
        // shared list is authoritative, so a deleted feed cannot reappear.
        if (!Array.isArray(input.legacy) || input.legacy.length > calendarLimit ||
            !input.legacy.every(validCalendar)) return reply({ error: 'Invalid saved calendar connections.' }, 400);
        this.storage.transactionSync(() => {
          if (!this.sql.exec('SELECT device FROM calendar_imports WHERE device = ?', deviceId).toArray().length) {
            for (const feed of input.legacy) {
              if (this.sql.exec('SELECT id FROM calendar_feeds WHERE id = ? OR path = ?', feed.id, feed.path).toArray().length) continue;
              const count = this.sql.exec('SELECT COUNT(*) AS total FROM calendar_feeds').toArray()[0].total;
              if (count >= calendarLimit) break;
              this.sql.exec('INSERT INTO calendar_feeds (id, name, path) VALUES (?, ?, ?)', feed.id, feed.name, feed.path);
            }
            this.sql.exec('INSERT INTO calendar_imports (device) VALUES (?)', deviceId);
          }
        });
        return reply({ calendars: this.sql.exec('SELECT id, name, path FROM calendar_feeds ORDER BY name, id').toArray() });
      }

      if (input?.action === 'save' && validCalendar(input.feed) && idPattern.test(input.feed.id)) {
        return this.storage.transactionSync(() => {
          const feed = input.feed;
          // Migrate the original legacy cookie to its stable hashed feed ID.
          this.sql.exec('DELETE FROM calendar_feeds WHERE id = ? AND path = ?', 'original', feed.path);
          const alreadySaved = this.sql.exec('SELECT id FROM calendar_feeds WHERE id = ?', feed.id).toArray().length;
          const count = this.sql.exec('SELECT COUNT(*) AS total FROM calendar_feeds').toArray()[0].total;
          if (!alreadySaved && count >= calendarLimit) return reply({ error: 'Disconnect a calendar before adding another.' }, 409);
          this.sql.exec('INSERT OR REPLACE INTO calendar_feeds (id, name, path) VALUES (?, ?, ?)', feed.id, feed.name, feed.path);
          return reply({ connected: true });
        });
      }
      if (input?.action === 'remove' && (input.id === 'original' || idPattern.test(input.id))) {
        this.sql.exec('DELETE FROM calendar_feeds WHERE id = ?', input.id);
        return reply({ connected: false });
      }
      return reply({ error: 'Invalid calendar request.' }, 400);
    }
    if (action === 'invite') {
      const code = random(32);
      const expiresAt = Date.now() + pairLifetime;
      const hashed = await hash(code);
      this.sql.exec('UPDATE metadata SET invite = ?, valid_until = ? WHERE id = 1', hashed, expiresAt);
      return reply({ space, code, expiresAt });
    }
    if (action === 'state') {
      const { revision } = this.metadata();
      const unchanged = url.searchParams.get('since') === String(revision);
      let refreshedCookie;
      if (device.expires - Date.now() < 30 * 24 * 60 * 60 * 1000) {
        this.sql.exec('UPDATE devices SET expires = ? WHERE id = ?', Date.now() + sessionLifetime * 1000, deviceId);
        refreshedCookie = deviceCookie(space, deviceId, secret);
      }
      return reply({ space, revision, ...(unchanged ? {} : this.readData()) }, 200, refreshedCookie);
    }
    if (action !== 'save') return reply({ error: 'Unknown sync action.' }, 404);

    let data;
    try { data = await boundedJSON(request); } catch { return reply({ error: 'This set of entries could not be uploaded.' }, 413); }
    if (!Number.isSafeInteger(data?.revision) || !Array.isArray(data?.differences) || !validSyncRecords(data.records, data.differences)) {
      return reply({ error: 'The saved entries could not be read for sync.' }, 400);
    }
    const encoded = encoder.encode(JSON.stringify({ records: data.records, differences: data.differences }));
    return this.storage.transactionSync(() => {
      const { revision } = this.metadata();
      if (data.revision !== revision) return reply({ error: 'Newer edits arrived. Retrying sync.' }, 409);
      if (request.headers.get('x-kathy-sync-version') !== '2') {
        const { records, differences } = this.readData();
        const newEntry = key => key.startsWith('["note",') || key.startsWith('["crm",');
        if (records.some(([key]) => newEntry(key)) || differences.some(({ key }) => newEntry(key))) {
          return reply({ error: 'Refresh Kathy HQ before syncing your latest changes.' }, 426);
        }
      }
      this.sql.exec('DELETE FROM chunks');
      for (let offset = 0; offset < encoded.byteLength; offset += 256 * 1024) {
        const bytes = encoded.slice(offset, offset + 256 * 1024).buffer;
        this.sql.exec('INSERT INTO chunks (part, bytes) VALUES (?, ?)', offset, bytes);
      }
      this.sql.exec('UPDATE metadata SET revision = ? WHERE id = 1', revision + 1);
      return reply({ space, revision: revision + 1 });
    });
  }
}
