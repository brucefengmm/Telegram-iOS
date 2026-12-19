#!/usr/bin/env node
// Download the Apple Distribution certificate (id X636RV88TG) as DER for keychain import.
// Env: ASC_KEY_ID, ASC_ISSUER_ID; key file at ~/.appstoreconnect/private_keys/AuthKey_<id>.p8
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';

const keyId = process.env.ASC_KEY_ID;
const issuer = process.env.ASC_ISSUER_ID;
const key = fs.readFileSync(`${process.env.HOME}/.appstoreconnect/private_keys/AuthKey_${keyId}.p8`, 'utf8');
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = b64url({ alg: 'ES256', kid: keyId, typ: 'JWT' });
const payload = b64url({ iss: issuer, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' });
const sig = crypto.sign('sha256', Buffer.from(`${head}.${payload}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');

const CERT_ID = 'X636RV88TG';
const res = await fetch(`https://api.appstoreconnect.apple.com/v1/certificates/${CERT_ID}`, {
  headers: { Authorization: `Bearer ${head}.${payload}.${sig}` },
});
const text = await res.text();
if (!res.ok) { console.error(`HTTP ${res.status}: ${text}`); process.exit(1); }
const j = JSON.parse(text);
const der = Buffer.from(j.data.attributes.certificateContent, 'base64');
const out = process.argv[2] || '/tmp/dist.der';
fs.writeFileSync(out, der);
console.log(`saved ${out} (${der.length} bytes)`);
