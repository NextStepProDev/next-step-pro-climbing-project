#!/usr/bin/env bash
#
# cf-origin-firewall.sh — port 443 answers Cloudflare only, port 81 nobody.
#
# Without it, anyone who knows the server's address talks to Nginx Proxy Manager
# directly, skips everything Cloudflare does in front of it, and picks their own
# CF-Connecting-IP — the header RateLimitFilter uses as the per-IP key.
#
# The rules live in our own chain, NSP-ORIGIN, jumped to from DOCKER-USER.
# Docker publishes ports by NAT and the FORWARD path, so the INPUT chain never
# sees that traffic — DOCKER-USER is the place Docker leaves for this. Matching:
#   * `--ctstate DNAT` — only connections Docker port-forwarded INTO a container.
#     The app's own outgoing HTTPS (Google OAuth, HaveIBeenPwned) also crosses
#     DOCKER-USER; the first version dropped it by port and the Google login
#     hung until a 504 (2026-06-23). Outgoing traffic is SNAT, never DNAT.
#   * `--ctorigsrc` / `--ctorigdstport` — the address and the port before NAT,
#     i.e. the visitor and the published host port, not the container's.
# Traffic from the server itself (deploy smoke tests, an SSH tunnel to the NPM
# panel on :81) goes through OUTPUT, not FORWARD, and is not affected.
#
# Port 80 is left open on purpose: NPM only redirects there, and it keeps the
# Let's Encrypt renewal safe.
#
# The Cloudflare ranges come from /etc/cf-origin-firewall/cloudflare-v4.txt,
# installed by setup-cf-origin-firewall.sh from cloudflare-v4.txt in this
# directory. A missing range = "522 Connection timed out" for the visitors
# that Cloudflare location serves.
#
# Safe to run again and again (rebuilds the chain). Refuses to touch anything
# when the list looks broken — a site closed to Cloudflare is down for all.
#
# Usage: sudo bash cf-origin-firewall.sh          (the systemd unit does it at boot)
#        sudo bash cf-origin-firewall.sh --remove (takes the rules out completely)

set -euo pipefail

RANGES_FILE="/etc/cf-origin-firewall/cloudflare-v4.txt"
CHAIN="NSP-ORIGIN"
CLOUDFLARE_PORT=443
CLOSED_PORT=81
# Cloudflare publishes 15 IPv4 ranges (checked 2026-12-22). Fewer than 10 means the
# list was cut or parsed wrong — better no change than a site closed to all.
# The same threshold stands in setup-cf-origin-firewall.sh.
MIN_RANGES=10

if [[ "${EUID}" -ne 0 ]]; then
  echo "Needs root: sudo bash cf-origin-firewall.sh" >&2
  exit 1
fi

if [[ "${1:-}" == "--remove" ]]; then
  while iptables -D DOCKER-USER -j "${CHAIN}" 2>/dev/null; do :; done
  iptables -F "${CHAIN}" 2>/dev/null || true
  iptables -X "${CHAIN}" 2>/dev/null || true
  echo "==> Origin firewall removed: port 443 AND the NPM panel on ${CLOSED_PORT} are open to everyone."
  exit 0
fi

RANGES=()
while read -r line; do
  [[ -z "${line}" ]] && continue
  if [[ ! "${line}" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$ ]]; then
    echo "ERROR: not an IPv4 range in ${RANGES_FILE}: ${line} — nothing changed." >&2
    exit 1
  fi
  RANGES+=("${line}")
done < <(cat "${RANGES_FILE}" 2>/dev/null || true)

if (( ${#RANGES[@]} < MIN_RANGES )); then
  echo "ERROR: ${#RANGES[@]} Cloudflare ranges in ${RANGES_FILE} (expected at least ${MIN_RANGES}) — nothing changed." >&2
  exit 1
fi

# At boot the unit starts right after docker.service, which creates
# DOCKER-USER a moment later.
for _ in $(seq 1 30); do
  iptables -L DOCKER-USER -n >/dev/null 2>&1 && break
  sleep 2
done
if ! iptables -L DOCKER-USER -n >/dev/null 2>&1; then
  echo "ERROR: no DOCKER-USER chain — is Docker running? Nothing changed." >&2
  exit 1
fi

iptables -N "${CHAIN}" 2>/dev/null || true
iptables -F "${CHAIN}"
for range in "${RANGES[@]}"; do
  iptables -A "${CHAIN}" -p tcp -m conntrack --ctstate DNAT --ctdir ORIGINAL \
    --ctorigsrc "${range}" --ctorigdstport "${CLOUDFLARE_PORT}" -j RETURN
done
for port in "${CLOUDFLARE_PORT}" "${CLOSED_PORT}"; do
  iptables -A "${CHAIN}" -p tcp -m conntrack --ctstate DNAT --ctdir ORIGINAL \
    --ctorigdstport "${port}" -j DROP
done

iptables -C DOCKER-USER -j "${CHAIN}" 2>/dev/null || iptables -I DOCKER-USER 1 -j "${CHAIN}"

echo "==> Origin firewall: ${CLOUDFLARE_PORT} only from ${#RANGES[@]} Cloudflare ranges, ${CLOSED_PORT} closed, 80 open."
