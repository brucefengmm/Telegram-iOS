#!/usr/bin/env node
// Link the team's ASC users as internal testers of the app + internal group.
import fs from 'node:fs';
import crypto from 'node:crypto';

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
    method, headers: { Authorization: `Bearer ${jwt()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, ok: res.ok, json };
}
const log = console.log;
const APP_ID = '6849444508';
const GROUP_ID = 'd1eefd0c-72d8-4fa6-b84b-2b69717452c1';

// 1. team users
const users = await api('GET', '/v1/users?limit=50');
const byEmail = {};
for (const u of users.json.data) byEmail[u.attributes.username] = u.id;
log('team users:', Object.keys(byEmail).join(', '));

// 2. for each user: create betaTester (user relationship) if missing, link to group
const emails = ['fengmeiyin@sweetpt.com', 'mma1987@qq.com', 'fengmeiyin@gmail.com'];
for (const email of emails) {
  const uid = byEmail[email];
  if (!uid) { log(`no user for ${email}`); continue; }

  // existing betaTester for this user?
  const btList = await api('GET', `/v1/betaTesters?filter[app]=${APP_ID}&limit=100`);
  let testerId = (btList.json?.data || []).find(t => t.relationships?.user?.data?.id === uid)?.id || null;

  if (!testerId) {
    const r = await api('POST', '/v1/betaTesters', {
      data: {
        type: 'betaTesters',
        attributes: {},
        relationships: {
          app: { data: { type: 'apps', id: APP_ID } },
          user: { data: { type: 'users', id: uid } },
        },
      },
    });
    if (r.ok) {
      testerId = r.json.data.id;
      log(`betaTester created for ${email} (${testerId})`);
    } else {
      const code = r.json?.errors?.[0]?.code || '';
      if (r.status === 409 || /exist/i.test(code)) {
        const again = await api('GET', `/v1/betaTesters?filter[app]=${APP_ID}&limit=100`);
        testerId = (again.json?.data || []).find(t => t.relationships?.user?.data?.id === uid)?.id || null;
        log(`betaTester existed for ${email} -> ${testerId || 'unresolvable'}`);
      } else {
        log(`betaTester create failed for ${email}: ${JSON.stringify(r.json).slice(0, 300)}`);
        continue;
      }
    }
  } else {
    log(`betaTester already linked for ${email}`);
  }

  if (testerId) {
    const link = await api('POST', `/v1/betaGroups/${GROUP_ID}/relationships/betaTesters`, {
      data: [{ type: 'betaTesters', id: testerId }],
    });
    log(`  -> group link ${email}: ${link.ok ? 'ok' : JSON.stringify(link.json).slice(0, 200)}`);
  }
}
log('done');
