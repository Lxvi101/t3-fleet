#!/bin/sh
# Older public install links used main/install.sh. Keep those links informative
# without automatically installing a service or activating desktop code.
cat <<'HELP'
T3 Fleet now runs as a custom frontend inside T3 Code on macOS.
Install Fleet Canvas from https://github.com/Lxvi101/t3-fleet#install-on-macos

For the standalone dashboard or an existing standalone installation, see
https://github.com/Lxvi101/t3-fleet/tree/legacy
HELP
exit 1
