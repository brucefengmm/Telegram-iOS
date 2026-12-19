#!/bin/zsh
# Fetch the exact pinned commits for the 3 remaining submodules (shallow, single-SHA fetches).
setopt err_exit
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0='url.https://gh-proxy.com/https://github.com/.insteadOf'
export GIT_CONFIG_VALUE_0='https://github.com/'
cd /Users/bruce/code/Telegram-IOS

PIN_TINYASR=58acbfdfd73e31523f4d9ec80b9aae3c0e582f49
PIN_TINYLID=dc720ee2289ff0cbf5959a888294be1b928ac072
PIN_WEBRTC=f52456fd658c01de0551d23a44ebfffe0f35c128

echo "== tinyasr (fresh init + single-SHA fetch)"
rm -rf third-party/tinyasr/tinyasr .git/modules/third-party/tinyasr
mkdir -p third-party/tinyasr/tinyasr
git init -q third-party/tinyasr/tinyasr
git -C third-party/tinyasr/tinyasr remote add origin https://github.com/dkaraush/tinyasr.git
git -C third-party/tinyasr/tinyasr fetch --depth 1 origin $PIN_TINYASR
git -C third-party/tinyasr/tinyasr checkout --detach FETCH_HEAD 2>&1 | tail -1
echo "tinyasr at: $(git -C third-party/tinyasr/tinyasr rev-parse HEAD)"

echo "== tinylid (fetch pin into existing repo)"
git -C third-party/tinylid/tinylid fetch --depth 1 origin $PIN_TINYLID
git -C third-party/tinylid/tinylid checkout --detach FETCH_HEAD 2>&1 | tail -1
echo "tinylid at: $(git -C third-party/tinylid/tinylid rev-parse HEAD)"

echo "== webrtc (fetch pin into existing repo)"
git -C third-party/webrtc/webrtc fetch --depth 1 origin $PIN_WEBRTC
git -C third-party/webrtc/webrtc checkout --detach FETCH_HEAD 2>&1 | tail -1
echo "webrtc at: $(git -C third-party/webrtc/webrtc rev-parse HEAD)"

echo "== nested .gitmodules check"
for r in third-party/tinyasr/tinyasr third-party/tinylid/tinylid third-party/webrtc/webrtc; do
  if [ -f "$r/.gitmodules" ]; then echo "$r HAS .gitmodules:"; cat "$r/.gitmodules" | grep -E "^\[|path|url" | head -10; else echo "$r: no nested submodules"; fi
done

echo "== final submodule status"
git submodule status
echo ALL_DONE
