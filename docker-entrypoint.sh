#!/bin/sh
set -e
# Chrome runs headed on this display: headless Chrome is easier to detect.
Xvfb "$DISPLAY" -screen 0 1920x1080x24 -nolisten tcp &
exec hushtab-server
