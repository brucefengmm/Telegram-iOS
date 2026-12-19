#!/usr/bin/env node
// Telegram TF App Store profiles: strict-exact bundle id matching, content verification, retry.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const keyId = process.env.ASC_KEY_ID;
const issuer = process.env.ASC_ISSUER_ID;
const key = fs.readFileSync(`${process.env.HOME}/.appstoreconnect/private_keys/AuthKey_${keyId}.p8`, 'utf8');

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url({ alg: 'ES256', kid: keyId, typ: 'JWT' });
  const payload = b64url({ iss: issuer, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${payload}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${payload}.${sig}`;
}

async function api(method, p, body) {
  const res = await fetch(`https://api.appstoreconnect.apple.com${p}`, {
    method,
    headers: { Authorization: `Bearer ${jwt()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, ok: res.ok, json, text };
}

const log = console.log;
const TEAM = 'D7A8G8U3NT';
const BASE = 'com.sweetpt.Telegram';
const DEST = path.join(os.homedir(), 'telegram-codesigning', 'profiles-appstore', 'profiles');
fs.mkdirSync(DEST, { recursive: true });

const jobs = [
  ['Telegram TF Telegram', '', 'Telegram'],
  ['Telegram TF Share', '.Share', 'Share'],
  ['Telegram TF NotificationContent', '.NotificationContent', 'NotificationContent'],
  ['Telegram TF NotificationService', '.NotificationService', 'NotificationService'],
  ['Telegram TF Widget', '.Widget', 'Widget'],
  ['Telegram TF Intents', '.SiriIntents', 'Intents'],
  ['Telegram TF BroadcastUpload', '.BroadcastUpload', 'BroadcastUpload'],
];

// distribution cert (newest Apple Distribution)
const certsResp = await api('GET', '/v1/certificates?limit=50');
const distCert = certsResp.json.data
  .filter(c => c.attributes.certificateType === 'DISTRIBUTION')
  .sort((a, b) => (a.attributes.expirationDate < b.attributes.expirationDate ? 1 : -1))[0];
log(`dist cert: ${distCert.id} exp ${distCert.attributes.expirationDate}`);

// all bundle ids, indexed by EXACT identifier
const bidsResp = await api('GET', '/v1/bundleIds?limit=200');
const bidByExact = {};
for (const b of bidsResp.json.data) bidByExact[b.attributes.identifier] = b.id;

// delete existing TF profiles (clean slate)
const profResp = await api('GET', '/v1/profiles?limit=200');
for (const p of profResp.json.data) {
  if (p.attributes.name.startsWith('Telegram TF ')) {
    const d = await api('DELETE', `/v1/profiles/${p.id}`);
    log(`deleted profile ${p.attributes.name} (${d.ok ? 'ok' : 'failed'})`);
  }
}

function verifyFile(file) {
  try {
    const xml = execFileSync('security', ['cms', '-D', '-i', file], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    const m = xml.match(/<key>application-identifier<\/key>\s*<string>([^<]+)<\/string>/);
    const apsM = xml.match(/<key>aps-environment<\/key>\s*<string>([^<]+)<\/string>/);
    return { appId: m ? m[1] : null, aps: apsM ? apsM[1] : null };
  } catch {
    return { appId: null, aps: null };
  }
}

let failures = 0;
for (const [name, suffix, file] of jobs) {
  const expected = BASE + suffix;
  const bid = bidByExact[expected];
  if (!bid) { log(`no bundle id for ${expected}`); failures++; continue; }

  let done = false;
  for (let attempt = 1; attempt <= 3 && !done; attempt++) {
    const created = await api('POST', '/v1/profiles', {
      data: {
        type: 'profiles',
        attributes: { name, profileType: 'IOS_APP_STORE' },
        relationships: {
          bundleId: { data: { type: 'bundleIds', id: bid } },
          certificates: { data: [{ type: 'certificates', id: distCert.id }] },
          devices: { data: [] },
        },
      },
    });
    if (!created.ok) { log(`create failed (${attempt}): ${JSON.stringify(created.json)}`); continue; }

    const contentB64 = created.json?.data?.attributes?.profileContent;
    if (!contentB64) { log(`no profileContent in create response (${attempt})`); continue; }

    const der = Buffer.from(contentB64, 'base64');
    const dest = path.join(DEST, `${file}.mobileprovision`);
    fs.writeFileSync(dest, der);

    const { appId, aps } = verifyFile(dest);
    if (appId === `${TEAM}.${expected}`) {
      log(`ok  ${file}.mobileprovision  app=${appId}  aps=${aps || '-'}`);
      done = true;
    } else {
      log(`attempt ${attempt} MISMATCH for ${file}: got ${appId}, want ${TEAM}.${expected} -> retrying`);
      await api('DELETE', `/v1/profiles/${created.json.data.id}`);
    }
  }
  if (!done) failures++;
}

log(failures === 0 ? '\nALL 7 TF PROFILES VERIFIED OK' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
