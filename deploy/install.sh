#!/usr/bin/env bash
# Installs the deploy timer as a systemd *user* unit (no root needed).
# Once per server, also run: sudo loginctl enable-linger "$USER"
# (otherwise user timers stop when you log out and do not start after a reboot).
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p ~/.config/systemd/user
cp systemd/party-deploy.service systemd/party-deploy.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now party-deploy.timer

if [ "$(loginctl show-user "$USER" --property=Linger --value)" != yes ]; then
  echo "Note: run 'sudo loginctl enable-linger $USER' so the timer survives logout and reboot."
fi
systemctl --user list-timers party-deploy.timer
