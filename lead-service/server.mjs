import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { CONSENT_VERSION, validateLead } from './request.mjs';

const LIMIT = 2048;
const WINDOW = 5 * 60 * 1000;
const MAX_PER_WINDOW = 10;
const MAX_CLIENTS = 10000;

export function openLeads(path, retentionDays) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA secure_delete = ON; PRAGMA busy_timeout = 1500;');
  db.exec('CREATE TABLE IF NOT EXISTS leads (email TEXT PRIMARY KEY, role TEXT NOT NULL, stage TEXT NOT NULL, consent_version TEXT NOT NULL, created_at TEXT NOT NULL) STRICT');
  const save = db.prepare('INSERT INTO leads (email, role, stage, consent_version, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING');
  const removeExpired = db.prepare('DELETE FROM leads WHERE created_at < ?');
  return {
    write(lead) { save.run(lead.email, lead.role, lead.stage, CONSENT_VERSION, new Date().toISOString()); },
    purge(now = Date.now()) { removeExpired.run(new Date(now - retentionDays * 86400000).toISOString()); },
    exportAll() { return db.prepare('SELECT * FROM leads ORDER BY created_at DESC').all(); },
    deleteEmail(email) { return db.prepare('DELETE FROM leads WHERE email = ?').run(email.trim().toLowerCase()).changes; },
    close() { db.close(); },
  };
}

async function smallBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMIT) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
function json(res, status, data) {
  // Responses intentionally do not distinguish newly saved from already saved.
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}
export function buildServer({ leads, origin, trustLocalProxy = false }) {
  const recent = new Map();
  function allow(address, now = Date.now()) {
    let bucket = recent.get(address);
    if (!bucket || bucket.until <= now) {
      if (recent.size >= MAX_CLIENTS) {
        for (const [key, value] of recent) if (value.until <= now) recent.delete(key);
        if (recent.size >= MAX_CLIENTS) return false;
      }
      bucket = { used: 0, until: now + WINDOW }; recent.set(address, bucket);
    }
    return ++bucket.used <= MAX_PER_WINDOW;
  }
  return createServer({ requestTimeout: 10000, headersTimeout: 8000, maxHeaderSize: 8192 }, async (req, res) => {
    if (req.url !== '/leads') return json(res, 404, { ok: false });
    if (req.headers.origin !== origin) return json(res, 403, { ok: false });
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (req.method !== 'POST') return json(res, 405, { ok: false });
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return json(res, 415, { ok: false });
    if (Number(req.headers['content-length']) > LIMIT) return json(res, 413, { ok: false });
    const socket = req.socket.remoteAddress || '';
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket);
    const asserted = req.headers['x-real-ip'];
    const address = trustLocalProxy && local && typeof asserted === 'string' && isIP(asserted) ? asserted : socket;
    if (!allow(address)) { res.setHeader('Retry-After', String(WINDOW / 1000)); return json(res, 429, { ok: false }); }
    let body;
    try {
      const raw = await smallBody(req);
      if (raw === null) return json(res, 413, { ok: false });
      body = JSON.parse(raw);
    } catch { return json(res, 400, { ok: false }); }
    const lead = validateLead(body);
    if (!lead) return json(res, 400, { ok: false });
    try {
      leads.write(lead);
      return json(res, 200, { ok: true });
    } catch {
      console.error('Lead record could not be stored');
      return json(res, 503, { ok: false });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.env.LEADS_DB;
  const retentionDays = Number(process.env.RETENTION_DAYS);
  if (!path || !isAbsolute(path) || !Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 730) {
    throw new Error('Configure a protected absolute database path and an approved retention period.');
  }
  process.umask(0o077);
  const leads = openLeads(path, retentionDays);
  leads.purge();
  const [action, email] = process.argv.slice(2);
  if (action === 'export') {
    process.stdout.write(JSON.stringify(leads.exportAll(), null, 2) + '\n');
    leads.close();
  } else if (action === 'delete' && email) {
    process.stdout.write(leads.deleteEmail(email) ? 'Removed\n' : 'Not found\n');
    leads.close();
  } else if (action) {
    leads.close();
    throw new Error('Unknown action');
  } else {
    const origin = process.env.LEADS_ORIGIN || '';
    if (new URL(origin).origin !== origin || !origin.startsWith('https://')) throw new Error('Configure an exact HTTPS website origin.');
    const server = buildServer({ leads, origin, trustLocalProxy: process.env.TRUST_LOCAL_PROXY === '1' });
    const cleanup = setInterval(() => {
      try { leads.purge(); } catch { console.error('Lead retention cleanup failed'); }
    }, 3600000);
    cleanup.unref();
    server.listen(Number(process.env.PORT || 3200), '127.0.0.1');
  }
}
