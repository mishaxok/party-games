#!/usr/bin/env bash
# Installs the deploy and backup timers as systemd *user* units (no root needed).
# Once per server, also run: sudo loginctl enable-linger "$USER"
# (otherwise user timers stop when you log out and do not start after a reboot).
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p ~/.config/systemd/user
cp systemd/party-*.service systemd/party-*.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now party-deploy.timer party-backup.timer

if [ "$(loginctl show-user "$USER" --property=Linger --value)" != yes ]; then
  echo "Note: run 'sudo loginctl enable-linger $USER' so the timer survives logout and reboot."
fi
systemctl --user list-timers 'party-*'
