#!/bin/sh
set -e
# Chrome runs headed on this display: headless Chrome is easier to detect.
# `docker restart` keeps /tmp: a lock left by the previous Xvfb makes the new one refuse to start.
rm -f "/tmp/.X${DISPLAY#:}-lock"
Xvfb "$DISPLAY" -screen 0 1920x1080x24 -nolisten tcp &
# Fail loudly if Xvfb did not come up: a headed launch would fail.
i=0
until [ -S "/tmp/.X11-unix/X${DISPLAY#:}" ]; do
  i=$((i + 1))
  [ "$i" -le 50 ] || { echo "Xvfb did not start on $DISPLAY" >&2; exit 1; }
  sleep 0.1
done
# Chrome leaves its profile lock behind, naming this container's hostname; a recreated container has another
# hostname, and Chrome then refuses the profile as in use on another computer. One server per profile volume.
rm -f "$HOME/.cache/hushtab/profile/Singleton"*
exec hushtab serve
