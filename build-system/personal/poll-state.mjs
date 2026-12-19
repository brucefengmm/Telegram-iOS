#!/usr/bin/env node
// Print the processingState of the latest Telegram Personal build (build number = RUN_NUMBER env).
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';

const keyId = process.env.ASC_KEY_ID;
const issuer = process.env.ASC_ISSUER_ID;
const runNumber = process.env.RUN_NUMBER;
const key = fs.readFileSync(`${process.env.HOME}/.appstoreconnect/private_keys/AuthKey_${keyId}.p8`, 'utf8');
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = b64url({ alg: 'ES256', kid: keyId, typ: 'JWT' });
const payload = b64url({ iss: issuer, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' });
const sig = crypto.sign('sha256', Buffer.from(`${head}.${payload}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');

const res = await fetch('https://api.appstoreconnect.apple.com/v1/apps/6849444508/builds', {
  headers: { Authorization: `Bearer ${head}.${payload}.${sig}` },
});
const text = await res.text();
if (!res.ok) { console.error(`HTTP ${res.status}: ${text}`); process.exit(1); }
const j = JSON.parse(text);
const builds = (j.data || []).filter(b => String(b.attributes.version) === String(runNumber));
if (!builds.length) { console.log('NOT_UPLOADED_YET'); process.exit(0); }
console.log(builds[0].attributes.processingState || '?');
