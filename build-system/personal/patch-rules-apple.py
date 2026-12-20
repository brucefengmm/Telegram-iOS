#!/usr/bin/env python3
"""Temporarily patch the pinned rules_apple so unsigned CI builds complete.

The pinned rules_apple revision checks profile embedding independently of
disable_legacy_signing: on device platforms it unconditionally appends the
provisioning_profile_partial, which requires a real provisioning profile.
For unsigned CI builds (AyuGram-style, ad-hoc result) we gate that partial
behind `"disable_legacy_signing" not in features` so enabling the
disable_legacy_signing feature skips it.

Usage:
  patch-rules-apple.py patch    # apply the guard change
  patch-rules-apple.py restore  # restore the original file

The workflow runs `patch` before the build and `restore` in an always() step,
so the submodule is never left modified in the git working tree.
"""
import sys
from pathlib import Path

RULES_PATH = Path('build-system/bazel-rules/rules_apple/apple/internal/ios_rules.bzl')

# Exact guard block from the pinned rules_apple revision (4 call sites share it).
PROFILE_GUARD = (
    '    if platform_prerequisites.platform.is_device:\n'
    '        processor_partials.append(\n'
    '            partials.provisioning_profile_partial('
)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'patch'
    original = RULES_PATH.read_bytes()

    if mode == 'restore':
        backup = Path(str(RULES_PATH) + '.unsigned-ci-backup')
        if backup.is_file():
            RULES_PATH.write_bytes(backup.read_bytes())
            backup.unlink()
            print(f'rules_apple restored from backup ({RULES_PATH})')
        else:
            print('no backup found; nothing to restore')
        return

    if mode != 'patch':
        raise SystemExit(f'unknown mode: {mode}')

    if PROFILE_GUARD.encode() not in original:
        raise SystemExit(
            'profile guard not found in the pinned rules_apple revision — '
            'the patch must be re-derived for this revision'
        )

    patched = original.decode('utf-8').replace(
        PROFILE_GUARD,
        PROFILE_GUARD.replace(
            'platform.is_device:',
            'platform.is_device and "disable_legacy_signing" not in features:'),
    )
    # Keep a backup so the always() restore step can undo exactly this change.
    Path(str(RULES_PATH) + '.unsigned-ci-backup').write_bytes(original)
    RULES_PATH.write_bytes(patched.encode('utf-8'))
    count = patched.count('"disable_legacy_signing" not in features')
    print(f'rules_apple patched: {count} profile guard(s) now honor disable_legacy_signing')


if __name__ == '__main__':
    main()
