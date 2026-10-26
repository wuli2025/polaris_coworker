#!/usr/bin/env bash
# Caddy renews its existing domain; only copy that domain's cert to the relay.
# Run as root. Never change or restart Caddy.
set -euo pipefail
exec 9>/run/polaris-relay-cert.lock
flock -n 9 || exit 0
domain=geo.43.156.236.227.sslip.io
source_dir=/var/lib/docker/volumes/migao-caddy-data/_data/caddy/certificates/acme-v02.api.letsencrypt.org-directory/$domain
dest=/etc/polaris-relay/certs
install -d -o root -g polaris-relay -m 750 "$dest"
work=$(mktemp -d "$dest/.pending.XXXXXX")
trap 'rm -f "$work/relay.crt" "$work/relay.key"; rmdir "$work"' EXIT
install -o root -g polaris-relay -m 640 "$source_dir/$domain.crt" "$work/relay.crt"
install -o root -g polaris-relay -m 640 "$source_dir/$domain.key" "$work/relay.key"
openssl x509 -in "$work/relay.crt" -noout -checkend 86400 >/dev/null
openssl x509 -in "$work/relay.crt" -noout -checkhost "$domain" >/dev/null
cert_pub=$(openssl x509 -in "$work/relay.crt" -pubkey -noout | openssl pkey -pubin -outform DER | sha256sum)
key_pub=$(openssl pkey -in "$work/relay.key" -pubout -outform DER | sha256sum)
test "$cert_pub" = "$key_pub"
if cmp -s "$work/relay.crt" "$dest/relay.crt" && cmp -s "$work/relay.key" "$dest/relay.key"; then exit 0; fi
mv "$work/relay.crt" "$dest/relay.crt"
mv "$work/relay.key" "$dest/relay.key"
if systemctl is-active --quiet polaris-relay; then systemctl restart polaris-relay; fi
