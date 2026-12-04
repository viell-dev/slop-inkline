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

# The launcher returns once Obsidian is started, so wait for its window, and
# then stay up for as long as the container does.
tries=0
until node -e 'fetch("http://127.0.0.1:9222/json/list").then(async (r) => process.exit((await r.json()).some((t) => t.type === "page" && t.url.startsWith("app://")) ? 0 : 1), () => process.exit(1))'; do
  tries=$((tries + 1))
  if [ "$tries" -gt 120 ]; then
    echo "Obsidian did not open a window" >&2
    exit 1
  fi
  sleep 0.5
done
echo "hand session ready"
exec sleep infinity
