#!/usr/bin/env bash
#
# setup-cf-origin-firewall.sh — installs cf-origin-firewall.sh on the server and
# applies it.
#
# Run by the Deploy workflow on every deployment and by provision-server.sh on a
# new machine, so a change to the rules or to cloudflare-v4.txt reaches the
# server with the next deploy. Safe to run again.
#
# Installs:  /usr/local/sbin/cf-origin-firewall.sh,
#            /etc/systemd/system/cf-origin-firewall.service (enabled),
#            /etc/cf-origin-firewall/cloudflare-v4.txt.
#
# Usage: sudo bash setup-cf-origin-firewall.sh <dir with the three files>

set -euo pipefail

SRC="${1:?usage: setup-cf-origin-firewall.sh <dir>}"
RANGES_DIR="/etc/cf-origin-firewall"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Needs root: sudo bash setup-cf-origin-firewall.sh <dir>" >&2
  exit 1
fi

echo "==> Origin firewall: installing"

# 1. The ranges, without comments. A list too short keeps the previous file: the
#    firewall would refuse it anyway, but at the next boot it would have nothing
#    to apply.
RANGES=$(sed -nE 's/^[[:space:]]*([0-9.]+\/[0-9]+)[[:space:]]*$/\1/p' "${SRC}/cloudflare-v4.txt")
COUNT=$(grep -c . <<<"${RANGES}" || true)
if (( COUNT < 10 )); then
  echo "ERROR: only ${COUNT} Cloudflare IPv4 ranges in cloudflare-v4.txt — firewall left as it was." >&2
  exit 1
fi
mkdir -p "${RANGES_DIR}"
printf '%s\n' "${RANGES}" > "${RANGES_DIR}/cloudflare-v4.txt.new"
mv "${RANGES_DIR}/cloudflare-v4.txt.new" "${RANGES_DIR}/cloudflare-v4.txt"

# 2. The script and the unit that re-applies it at every boot.
install -m 0755 "${SRC}/cf-origin-firewall.sh" /usr/local/sbin/cf-origin-firewall.sh
install -m 0644 "${SRC}/cf-origin-firewall.service" /etc/systemd/system/cf-origin-firewall.service
systemctl daemon-reload
systemctl enable cf-origin-firewall.service >/dev/null 2>&1

# 3. Apply now. The script itself refuses a broken list and changes nothing;
#    its reason goes to the journal, so show it here, in the deploy log.
if ! systemctl restart cf-origin-firewall.service; then
  journalctl -u cf-origin-firewall.service -n 5 --no-pager -o cat || true
  exit 1
fi

# 4. Until 2026-12-22 the same unit wrote its rules straight into DOCKER-USER.
#    They are still there under the new jump, and their frozen Cloudflare list
#    would keep dropping a range added later. DOCKER-USER held nothing else
#    (checked on the server 2026-12-22), so it is replaced whole, in one atomic
#    restore — the ports are never open in between. No-op once done.
if iptables -S DOCKER-USER | grep -- '--dport 443 -j DROP' >/dev/null; then
  printf '%s\n' '*filter' ':DOCKER-USER - [0:0]' '-A DOCKER-USER -j NSP-ORIGIN' 'COMMIT' \
    | iptables-restore --noflush
  echo "==> Old rules removed; DOCKER-USER now only jumps to NSP-ORIGIN."
fi

echo "==> Origin firewall active: $(iptables -S NSP-ORIGIN | grep -c -- '-j RETURN') Cloudflare ranges on 443, 81 closed, 80 open."
