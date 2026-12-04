#!/bin/sh
# Starts a sandboxed Obsidian with the built plugin under a virtual display,
# with its debugging port open on the container's own loopback, and stays up
# until the container stops. hand.mjs then drives it, one command at a time.
set -eu

screen="${HAND_SCREEN:-1600x1000x24}"
Xvfb :99 -screen 0 "$screen" -nolisten tcp -noreset >/tmp/hand-xvfb.log 2>&1 &
tries=0
until DISPLAY=:99 xset q >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -gt 40 ]; then
    echo "Xvfb did not start:" >&2
    cat /tmp/hand-xvfb.log >&2
    exit 1
  fi
  sleep 0.25
done
export DISPLAY=:99
herbstluftwm >/tmp/hand-wm.log 2>&1 &

vault="${HAND_VAULT:-/home/node/inkline/test/e2e/vaults/basic}"
npx obsidian-launcher launch --copy \
  --plugin "${E2E_PLUGIN_DIR:-/home/node/inkline/packaged/inkline}" \
  --version "${HAND_OBSIDIAN:-latest}" \
  --installer "${HAND_INSTALLER:-latest}" \
  --cache "${OBSIDIAN_CACHE_DIR:-/cache}" \
  "$vault" -- \
  --remote-debugging-port=9222 --no-sandbox --disable-dev-shm-usage

# Bound the whole wait, including a stalled debugging connection.
timeout 90s node /hc/ready.mjs || {
  echo "Timed out waiting for Obsidian's window and the loaded Inkline plugin" >&2
  exit 1
}
echo "hand session ready"
exec sleep infinity
