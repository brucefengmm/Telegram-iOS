#!/bin/zsh
# Fetch the pinned snapshots of the 3 remaining submodules as codeload tarballs
# (git metadata not needed for building; only the file trees matter).
setopt err_exit
cd /Users/bruce/code/Telegram-IOS

fetch_tar() {
  local repo=$1 pin=$2 dest=$3
  local urls=(
    "https://codeload.github.com/$repo/tar.gz/$pin"
    "https://gh-proxy.com/https://codeload.github.com/$repo/tar.gz/$pin"
    "https://ghproxy.net/https://codeload.github.com/$repo/tar.gz/$pin"
  )
  mkdir -p "$dest"
  for u in $urls; do
    echo "trying $u"
    if curl -sSL --fail --connect-timeout 15 -m 1200 -o /tmp/_sub.tar.gz "$u"; then
      if tar -tzf /tmp/_sub.tar.gz >/dev/null 2>&1; then
        find "$dest" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
        tar -xzf /tmp/_sub.tar.gz -C "$dest" --strip-components 1
        echo "OK: $dest ($(du -sh "$dest" | cut -f1))"
        return 0
      fi
    fi
    echo "failed: $u"
  done
  return 1
}

fetch_tar dkaraush/tinyasr      58acbfdfd73e31523f4d9ec80b9aae3c0e582f49 third-party/tinyasr/tinyasr
fetch_tar dkaraush/tinylid      dc720ee2289ff0cbf5959a888294be1b928ac072 third-party/tinylid/tinylid
fetch_tar ali-fareed/webrtc     f52456fd658c01de0551d23a44ebfffe0f35c128 third-party/webrtc/webrtc

echo "== sanity"
ls third-party/tinyasr/tinyasr | head -3
ls third-party/tinylid/tinylid | head -3
ls third-party/webrtc/webrtc | head -5
echo ALL_DONE
