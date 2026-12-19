#!/usr/bin/env bash
#
# SEO / crawler smoke test.
#
# Catches the silent indexing failures that unit tests can't reach, because they
# live in nginx config + robots.txt, not in Java:
#   - the nginx $is_bot meta-refresh LOOP (a search crawler wrongly added to the
#     bot list gets bounced /aktualnosci -> /api/og -> meta-refresh -> /aktualnosci
#     forever -> GSC "Redirect error" -> pages deindexed),
#   - robots.txt fat-fingers (a stray "Disallow: /" blanks the whole site,
#     a dropped "Sitemap:" line hides the map).
#
# Safe & cheap: a handful of read-only GETs. It does NOT run in the browser or
# inside the app process — zero impact on the running app, its RAM, or its speed.
# It just visits a few pages like a human would, then exits.
#
# Where it runs: from your laptop it asks the public address. Deploy runs it ON the
# server with SMOKE_LOCAL=1, which sends every request to nginx on this machine
# (`--resolve` to 127.0.0.1) under the site's own host name. Reason: Cloudflare's
# Bot Fight Mode answers 403 to a curl from a CI runner, so a public check would
# fail a healthy release.
#
# Usage:  ./seo-smoke.sh [BASE_URL]      (default: https://nextsteppro.pl)
# Exit:   0 = all checks passed, 1 = at least one check failed.

set -uo pipefail

BASE="${1:-https://nextsteppro.pl}"
GOOGLE_UA="Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
FB_UA="facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"
FAILED=0

# SMOKE_LOCAL=1: ask nginx on this machine, not the public address (see the header).
# `-k`: the request goes to 127.0.0.1, so the certificate cannot match; the
# connection never leaves the machine.
if [ -n "${SMOKE_LOCAL:-}" ]; then
  curl() {
    local arg host=""
    for arg in "$@"; do
      case "$arg" in https://*) host="${arg#https://}"; host="${host%%/*}" ;; esac
    done
    command curl -k ${host:+--resolve "${host}:443:127.0.0.1"} "$@"
  }
fi

pass() { echo "OK   $1"; }
fail() { echo "FAIL $1"; FAILED=1; }

get() { curl -sS -m 15 "$@"; }

# ⚠️ Search a captured body with a here-string, never `echo "$BODY" | grep -q`. grep -q exits on
# the first match and closes the pipe; once the body outgrows what echo writes before that (the
# multilingual sitemap is ~55 KB), echo dies of SIGPIPE and pipefail reports the pipeline as failed
# although grep matched. A positive check then fails a healthy deploy, and a negative one (3b)
# passes when it should fail.
contains()  { grep -q  -- "$2" <<<"$1"; }
containsi() { grep -qi -- "$2" <<<"$1"; }

echo "SEO smoke against ${BASE}"
echo "---"

# 1. robots.txt sanity -------------------------------------------------------
ROBOTS=$(get "${BASE}/robots.txt" || true)
if containsi "$ROBOTS" "^Sitemap:"; then
  pass "robots.txt advertises a Sitemap:"
else
  fail "robots.txt is missing the Sitemap: line"
fi
# A "Disallow: /" is only dangerous when it sits under "User-agent: *" (blocks
# every crawler). A per-bot "Disallow: /" (e.g. Cloudflare's managed blocks for
# GPTBot/ClaudeBot/CCBot) is intentional and fine, so we must scope the check to
# the "*" group rather than flagging every Disallow line.
if printf '%s\n' "$ROBOTS" | awk '
    function val(s){ sub(/^[^:]*:[[:space:]]*/,"",s); gsub(/[[:space:]]/,"",s); return s }
    { line=$0; sub(/\r$/,"",line) }
    line ~ /^[[:space:]]*#/ { next }
    tolower(line) ~ /^[[:space:]]*user-agent:/ {
        if (prev_rule) star=0          # a rule before this UA means a new group starts
        if (val(line)=="*") star=1
        prev_rule=0; next
    }
    tolower(line) ~ /^[[:space:]]*disallow:/ {
        if (star==1 && val(line)=="/") blocked=1
        prev_rule=1; next
    }
    tolower(line) ~ /^[[:space:]]*allow:/ { prev_rule=1; next }
    line ~ /^[[:space:]]*$/ { prev_rule=1 }
    END { exit blocked?1:0 }
  '; then
  pass "robots.txt allows crawling under User-agent: * (per-bot AI blocks are fine)"
else
  fail "robots.txt blocks ALL crawlers (Disallow: / under User-agent: *)"
fi

# 2. sitemap.xml reachable & well-formed-ish ---------------------------------
SITEMAP=$(get "${BASE}/sitemap.xml" || true)
if contains "$SITEMAP" "<urlset"; then
  pass "sitemap.xml served with <urlset>"
else
  fail "sitemap.xml missing or has no <urlset> root"
fi

# 3. THE bot-UA loop guard ---------------------------------------------------
# Pull a real published detail page straight from the sitemap so this stays
# correct as content changes (no hardcoded IDs).
DETAIL_URL=$(grep -m1 -oE "https?://[^<\"]+/(aktualnosci|kursy|team/(instruktorzy|zawodnicy))/[a-f0-9-]+" <<<"$SITEMAP")

if [ -z "$DETAIL_URL" ]; then
  echo "WARN no published detail page found in sitemap — skipping crawler-loop check"
else
  DPATH="/$(echo "$DETAIL_URL" | cut -d/ -f4-)"
  echo "---"
  echo "Using detail page: ${DPATH}"

  # 3a. Social scraper MUST receive the server-rendered OG stub.
  FB_BODY=$(get -A "$FB_UA" "${BASE}${DPATH}" || true)
  if containsi "$FB_BODY" 'property="og:title"'; then
    pass "social scraper (facebookexternalhit) gets the OG stub"
  else
    fail "social scraper did NOT get OG tags — link previews broken"
  fi

  # 3b. Search crawler MUST receive the SPA, never a meta-refresh.
  # A meta-refresh served to Googlebot is the exact signature of the $is_bot
  # loop that deindexes pages.
  G_BODY=$(get -A "$GOOGLE_UA" "${BASE}${DPATH}" || true)
  if containsi "$G_BODY" 'http-equiv="refresh"'; then
    fail "search crawler got a meta-refresh — \$is_bot LOOP (GSC redirect error risk)"
  else
    pass "search crawler (Googlebot) gets the SPA, no meta-refresh loop"
  fi

  # 3c. The shell served for detail pages must not name a canonical: React sets the right one, and
  # a canonical in the shell (it once carried the home page's) makes every course and article
  # claim to be a copy of another page.
  if contains "$G_BODY" ' rel="canonical"'; then
    fail "the SPA shell carries a canonical — every page without its own file would claim it"
  else
    pass "the SPA shell names no canonical"
  fi
fi

# 4. Every language is its own URL in the raw HTML too -------------------------
# nginx serves /prerender/<route>.<lang>.html by ?language=; a canonical pointing anywhere else
# folds that language back into another page (the bug that kept EN/ES out of the index).
echo "---"
LANG_BODY=$(get "${BASE}/kursy?language=en" || true)
# Host-agnostic on purpose: the canonical always names the production host, BASE may not.
if contains "$LANG_BODY" ' rel="canonical" href="[^"]*/kursy?language=en"'; then
  pass "/kursy?language=en is canonical to itself in the raw HTML"
else
  fail "/kursy?language=en raw HTML lacks its own canonical — prerender or nginx map broken"
fi

# Retired header stays retired ------------------------------------------------
# X-XSS-Protection is ignored by every current browser and its legacy filter could be abused to
# blank out parts of a page; CSP is the control. Lives in nginx, so only a live request can see it.
echo "---"
if curl -sSI -m 15 "${BASE}/" | tr -d '\r' | grep -qi '^x-xss-protection:'; then
  fail "X-XSS-Protection is back on the SPA shell (retired header, CSP is the control)"
else
  pass "no X-XSS-Protection header on the SPA shell"
fi

echo "---"
if [ "$FAILED" -ne 0 ]; then
  echo "SEO smoke FAILED — see FAIL lines above."
  exit 1
fi
echo "SEO smoke passed: robots, sitemap and crawler routing all healthy."
