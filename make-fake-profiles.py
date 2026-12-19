#!/usr/bin/env python3
"""Create fake (simulator-only) provisioning profiles for the personal Telegram bundle ids.

Source: build-system/fake-codesigning (official-bundle fakes, self-signed cert).
Patches application-identifier / team / app groups / aps-environment, re-signs with
the same self-signed cert, writes to ~/telegram-codesigning/fake-profiles/.

Used ONLY so bazel analysis passes and the app entitlements include aps-environment
for the personal bundle id. Device installs use real profiles created by Xcode.
"""
import os
import re
import subprocess
import plistlib
import uuid
import datetime

REPO = os.path.dirname(os.path.abspath(__file__))
FAKE = os.path.join(REPO, 'build-system', 'fake-codesigning')
OUT = os.path.expanduser('~/telegram-codesigning/fake-profiles')
P12 = os.path.join(FAKE, 'certs', 'SelfSigned.p12')

TEAM = 'D7A8G8U3NT'
TEAM_NAME = 'Shenzhen Hongshu Technology Co., Ltd.'
BASE = 'com.sweetpt.Telegram'
GROUP = f'group.{BASE}'

# (source fake profile, bundle-id suffix, destination name, aps environment)
JOBS = [
    ('Telegram.mobileprovision', '', 'Telegram', 'development'),
    ('Share.mobileprovision', '.Share', 'Share', None),
    ('NotificationContent.mobileprovision', '.NotificationContent', 'NotificationContent', None),
    ('NotificationService.mobileprovision', '.NotificationService', 'NotificationService', None),
    ('Widget.mobileprovision', '.Widget', 'Widget', None),
    ('Intents.mobileprovision', '.SiriIntents', 'Intents', None),
    ('BroadcastUpload.mobileprovision', '.BroadcastUpload', 'BroadcastUpload', None),
]


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, **kw)


def extract_p12():
    out = run(['openssl', 'pkcs12', '-legacy', '-in', P12, '-passin', 'pass:', '-nodes', '-nokeys'])
    cert = out.stdout.decode()
    out = run(['openssl', 'pkcs12', '-legacy', '-in', P12, '-passin', 'pass:', '-nodes', '-nocerts'])
    key = out.stdout.decode()
    return cert, key


def decode_profile(path):
    out = run(['security', 'cms', '-D', '-i', path])
    return out.stdout


def patch(plist_bytes, bundle_id, aps, name):
    d = plistlib.loads(plist_bytes)
    d['Name'] = name
    d['UUID'] = str(uuid.uuid4()).upper()
    d['TeamName'] = TEAM_NAME
    d['TeamIdentifier'] = [TEAM]
    d['CreationDate'] = datetime.datetime.now(datetime.timezone.utc)
    d['ExpirationDate'] = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=3650)
    ent = d['Entitlements']
    ent['application-identifier'] = f'{TEAM}.{bundle_id}'
    ent['com.apple.developer.team-identifier'] = TEAM
    if 'com.apple.security.application-groups' in ent or True:
        ent['com.apple.security.application-groups'] = [GROUP]
    if 'keychain-access-groups' in ent:
        ent['keychain-access-groups'] = [f'{TEAM}.*']
    if aps:
        ent['aps-environment'] = aps
    else:
        ent.pop('aps-environment', None)
    # Drop entitlements a personal App ID can never have
    for k in [
        'com.apple.developer.carplay-messaging',
        'com.apple.developer.in-app-payments',
        'com.apple.developer.pushkit.unrestricted-voip',
        'com.apple.developer.usernotifications.communication',
        'com.apple.developer.usernotifications.filtering',
        'com.apple.developer.background-tasks.continued-processing.gpu',
        'com.apple.developer.applesignin',
        'com.apple.developer.associated-domains',
        'beta-reports-active',
    ]:
        ent.pop(k, None)
    return plistlib.dumps(d)


def resign(plist_bytes, cert_pem, key_pem, dest):
    with tempfile_plist(plist_bytes) as p, tempfile_cert(cert_pem, key_pem) as (c, k):
        run(['openssl', 'smime', '-sign', '-in', p, '-signer', c, '-inkey', k,
             '-outform', 'DER', '-binary', '-nodetach', '-out', dest])


import contextlib


@contextlib.contextmanager
def tempfile_plist(data):
    path = '/tmp/_fake_profile.plist'
    with open(path, 'wb') as f:
        f.write(data)
    yield path


@contextlib.contextmanager
def tempfile_cert(cert_pem, key_pem):
    c, k = '/tmp/_fake_cert.pem', '/tmp/_fake_key.pem'
    with open(c, 'w') as f:
        f.write(cert_pem)
    with open(k, 'w') as f:
        f.write(key_pem)
    yield c, k


def main():
    os.makedirs(OUT, exist_ok=True)
    cert_pem, key_pem = extract_p12()
    for src, suffix, dest_name, aps in JOBS:
        src_path = os.path.join(FAKE, 'profiles', src)
        bundle_id = BASE + suffix
        name = f'Telegram Personal Fake {dest_name}'
        patched = patch(decode_profile(src_path), bundle_id, aps, name)
        dest = os.path.join(OUT, f'{dest_name}.mobileprovision')
        resign(patched, cert_pem, key_pem, dest)
        # verify round-trip
        check = run(['openssl', 'smime', '-verify', '-noverify', '-inform', 'DER', '-in', dest])
        parsed = plistlib.loads(check.stdout)
        assert parsed['Entitlements']['application-identifier'] == f'{TEAM}.{bundle_id}', parsed['Entitlements']['application-identifier']
        print(f'ok: {dest} -> {parsed["Entitlements"]["application-identifier"]} aps={parsed["Entitlements"].get("aps-environment")}')
    print('done')


if __name__ == '__main__':
    main()
