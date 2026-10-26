#!/usr/bin/env bash
# Initial installation on the inventoried Singapore Ubuntu host. Run via sudo.
set -euo pipefail
test "$(id -u)" = 0
cd "$(dirname "$0")"
if systemctl cat polaris-relay.service >/dev/null 2>&1; then
  echo 'Already installed; use the update/rollback procedure in docs/deploy-singapore.md.' >&2
  exit 1
fi
if ss -H -lntup | grep -Eq ':(8443|7842|3340)\b'; then echo 'Relay port is in use' >&2; exit 1; fi
getent passwd polaris-relay >/dev/null || useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin polaris-relay
install -d -m 755 /opt/polaris-relay
install -d -o root -g polaris-relay -m 750 /etc/polaris-relay
work=$(mktemp -d /opt/polaris-relay/download.XXXXXX)
trap 'rm -f "$work/relay.tar.gz" "$work/iroh-relay"; rmdir "$work"' EXIT
curl --fail --location --retry 3 --max-time 180 -o "$work/relay.tar.gz" https://github.com/n0-computer/iroh/releases/download/v1.0.2/iroh-relay-v1.0.2-x86_64-unknown-linux-musl.tar.gz
echo "3d6c37a66f8b21da620f9d83ce4682639aa2de9910bbf1e8e7981cf8478964ea  $work/relay.tar.gz" | sha256sum --check --status
tar -xzf "$work/relay.tar.gz" -C "$work" --no-same-owner
install -m 755 "$work/iroh-relay" /opt/polaris-relay/iroh-relay-v1.0.2
install -m 755 sync-cert.sh /opt/polaris-relay/sync-cert.sh
install -o root -g polaris-relay -m 640 config.toml /etc/polaris-relay/config.toml
/opt/polaris-relay/sync-cert.sh
install -m 644 polaris-relay.service polaris-relay-cert.service polaris-relay-cert.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now polaris-relay.service polaris-relay-cert.timer
systemctl --no-pager --full status polaris-relay.service
