# Serwer produkcyjny Climbing — provisioning & disaster recovery

Kompletny runbook odtworzenia produkcji na czystym serwerze (Ubuntu, amd64 lub ARM/aarch64).
Warstwę systemową stawia automat `provision-server.sh`; sekrety i dane wgrywa się ręcznie
(nie mogą być w git). Wszystkie skrypty są w tym katalogu (`hub/`).

## Co jest zautomatyzowane vs ręczne

| Warstwa | Jak | Źródło |
|---|---|---|
| Docker, swap, rclone, cron, backup, logrotate, firewall CF | **`sudo bash provision-server.sh`** | repo (`hub/`) |
| `docker-compose.prod.yml` | kopiuj na serwer | repo (`hub/`) |
| `.env` (hasła DB/JWT/mail/OAuth) | ręcznie | **manager haseł** |
| `rclone.conf` (token GDrive + hasła crypt) | ręcznie | **manager haseł / stary serwer** |
| `/etc/nsp-backup.env` (`HEALTHCHECK_URL`, `OFFSITE_URL`) | ręcznie | **manager haseł / healthchecks.io / sekcja E** |
| NPM `data/` + `letsencrypt/` (proxy hosty + certy) | kopiuj lub re-issue | stary serwer / Let's Encrypt |
| Dane: baza + wolumen uploadów | pg_dump/restore + tar | stary serwer / backup GDrive |

## Skrypty w `hub/`

- **`provision-server.sh`** — orkiestrator całości (idempotentny, `sudo bash`)
- **`setup-swap.sh`** — 2 GB swap, swappiness 10
- **`nsp-backup.sh`** + **`nsp-backup.logrotate`** — codzienny backup: `pg_dump` + tar uploadów (tylko gdy pliki się zmieniły, najrzadziej co 30 dni) → `rclone copy` na zaszyfrowany Google Drive (`gdrive-crypt:`) i druga zaszyfrowana kopia do Oracle Object Storage, której serwer nie może skasować (sekcja E). Retencja **7 dni lokalnie, 40 dni na GDrive, 90 dni dla ręcznych zrzutów w `/backups/milestones`** (archiwa starzeją się niezależnie; najnowsze archiwum plików zostaje lokalnie zawsze). Wszystkie trzy liczby są obietnicą w polityce prywatności. Każdy artefakt jest weryfikowany przed nadaniem właściwej nazwy, a wynik przebiegu raportowany do healthchecks.io. Cron root `0 3 * * *`. **Odtwarzanie: `RESTORE.md`.**
- **`cf-origin-firewall.sh`** + **`cf-origin-firewall.service`** + **`cloudflare-v4.txt`** — hardening: porty 80 i 443 tylko z zakresów IP Cloudflare, 81 (panel NPM) zablokowany. Odnawianie certów idzie przez port 80, ale przez Cloudflare, więc rekord DNS musi być „proxied”. Własny łańcuch `NSP-ORIGIN` wpięty w `DOCKER-USER`, dopasowanie `--ctstate DNAT`, żeby nie łapać wyjścia backendu na HTTPS (Google OAuth). Wraca po restarcie maszyny i Dockera.
  - **Instaluje go `setup-cf-origin-firewall.sh`, przy każdym Deployu** (od 22.12.2026) i z `provision-server.sh`. Nieudana instalacja to `WARN: origin firewall` w logu, **nie czerwony Deploy**; stare reguły wtedy zostają.
  - **Lista adresów jest w `cloudflare-v4.txt`, nie w nginx**: nginx aplikacji stoi za NPM i nigdy nie widzi adresu Cloudflare. Co poniedziałek porównuje ją `.github/workflows/cloudflare-ips.yml`; czerwony przebieg = poprawić plik, podbić `VERSION`, Deploy.
  - **Wyłączenie awaryjne:** `sudo /usr/local/sbin/cf-origin-firewall.sh --remove` — do restartu maszyny lub Dockera albo następnego Deployu. ⚠️ Otwiera też panel NPM na 81. Na trwałe: najpierw `sudo systemctl disable --now cf-origin-firewall`. Z powrotem: `sudo systemctl enable cf-origin-firewall && sudo systemctl restart cf-origin-firewall`.

---

## A. Provisioning nowego serwera (od zera)

1. **Utwórz instancję** (Oracle A1 ARM 1/6 lub inną), publiczny IPv4 ON, klucz SSH `ssh-key-2026-03-29.key`, porty 80/443 otwarte w Security List. Zaloguj się: `ssh -i <klucz> ubuntu@<IP>`.

2. **Wgraj `hub/` na serwer** (lub sklonuj repo), wejdź do katalogu i:
   ```bash
   sudo bash provision-server.sh
   ```
   Stawia Docker + swap + rclone + cron + backup + firewall. Wypisze na końcu listę kroków ręcznych.

3. **Wyloguj się i zaloguj ponownie** (grupa `docker` zadziała bez `sudo`).

4. **Sekrety i config:**
   ```bash
   mkdir -p ~/nsp-app
   # docker-compose.prod.yml — z repo hub/
   # .env — z managera haseł (POSTGRES_*, JWT_SECRET, MAIL_*, OAUTH2_GOOGLE_*, GHCR_OWNER, VERSION, ADMIN_EMAIL)
   sudo mkdir -p /root/.config/rclone
   # rclone.conf -> /root/.config/rclone/rclone.conf (chmod 600), z managera haseł
   sudo rclone listremotes --long     # sanity: gdrive: drive + gdrive-crypt: crypt
   sudo rclone lsd gdrive-crypt:      # sanity: widać foldery db/ files/ = token+crypt OK

   # Monitor kopii — bez tego nieudany backup jest cichy (cron mailuje roota donikąd).
   # URL checka z healthchecks.io; plik tworzy provision-server.sh, tu wypełniasz wartość.
   sudo sh -c 'echo HEALTHCHECK_URL=\"https://hc-ping.com/<uuid>\" > /etc/nsp-backup.env'
   sudo chmod 600 /etc/nsp-backup.env
   ```

5. **Reverse proxy (NPM) — wstaje PIERWSZY** (tworzy sieć `first-aid-kit_default`):
   ```bash
   # ~/nginx-proxy-manager/ : docker-compose.yml + data/ + letsencrypt/ (kopia ze starego serwera)
   cd ~/nginx-proxy-manager && docker compose up -d
   ```
   Jeśli brak certów — wystaw nowe w panelu NPM (`<IP>:81`) po przełączeniu DNS, albo Cloudflare DNS-01.

6. **Aplikacja:**
   ```bash
   cd ~/nsp-app && docker compose -f docker-compose.prod.yml up -d
   ```

7. **Firewall** (jeśli provision odłożył start bo docker nie stał):
   ```bash
   sudo systemctl start cf-origin-firewall
   sudo iptables -S NSP-ORIGIN    # sanity: reguły CF + DROP 80/443/81
   ```

8. **Odcisk serwera dla Deploy** (także po każdej zmianie kluczy hosta). Bez niego Deploy odmawia startu:
   ```bash
   # Na serwerze. Koniecznie klucz ECDSA: tylko ten porównuje akcja SSH, z ed25519 deploy pada
   ssh-keygen -lf /etc/ssh/ssh_host_ecdsa_key.pub | awk '{print $2}'
   ```
   Wynik (`SHA256:…`) wpisz na GitHubie: Settings → Secrets and variables → Actions → `DEPLOY_HOST_FINGERPRINT`.

---

## B. Migracja danych ze starego serwera

```bash
# Baza (do PUSTEJ bazy na nowym — wcześniej: DROP SCHEMA public CASCADE; CREATE SCHEMA public;)
ssh old 'docker exec nsp-postgres-prod sh -c "pg_dump -U \$POSTGRES_USER -d \$POSTGRES_DB"' \
  | ssh new 'docker exec -i nsp-postgres-prod sh -c "psql -U \$POSTGRES_USER -d \$POSTGRES_DB"'

# Wolumen uploadów (zdjęcia)
ssh old 'docker run --rm -v nsp-app_uploads_data_prod:/v alpine tar -czf - -C /v .' \
  | ssh new 'docker run --rm -i -v nsp-app_uploads_data_prod:/v alpine tar -xzf - -C /v'
```
Backend przez Flyway zwaliduje odtworzony schemat (żadnych migracji do wykonania).

---

## C. Odtworzenie z BACKUPU (gdy starego serwera już nie ma)

Backupy są na Google Drive (`gdrive-crypt:`), zaszyfrowane, **40 ostatnich dni**. Gdy tam ich nie ma
(np. po włamaniu), druga kopia jest w Oracle: `RESTORE.md`, sekcja 1a.

**Pełny runbook odtwarzania (z weryfikacją i ćwiczeniem na tymczasowym kontenerze):
[`RESTORE.md`](./RESTORE.md).** Poniżej sam skrót do postawienia nowego serwera.

```bash
# 1. Seed lokalny z GDrive
sudo rclone copy gdrive-crypt: /backups

# 2. Sprawdź kopię, ZANIM ją wlejesz (`gunzip -t` tu nie wystarcza — patrz RESTORE.md)
sudo gunzip -c /backups/db/<DATA>.sql.gz | tail -20 | grep -q 'PostgreSQL database dump complete' \
  && echo OK || echo "zrzut obcięty — weź inną datę"

# 3. Baza z wybranego dumpa (ON_ERROR_STOP: bez tego psql kończy sukcesem
#    na bazie odtworzonej w połowie)
gunzip -c /backups/db/<DATA>.sql.gz \
  | docker exec -i nsp-postgres-prod sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -v ON_ERROR_STOP=1'

# 4. Uploady z tarballa Z TEJ SAMEJ DATY co baza
docker run --rm -i -v nsp-app_uploads_data_prod:/v alpine tar -xzf - -C /v \
  < /backups/files/<DATA>.tar.gz
docker run --rm -v nsp-app_uploads_data_prod:/v alpine chown -R 1001:1001 /v
```

---

## D. Weryfikacja (po wszystkim)

```bash
# Przez Cloudflare (realny ruch)
curl -sI https://nextsteppro.pl/ | head -1
curl -s -o /dev/null -w "%{http_code}\n" https://nextsteppro.pl/api/settings/home

# Firewall działa (bezpośredni 443 spoza CF = timeout, przez CF = 200)
curl --resolve nextsteppro.pl:443:<NEW_IP> --connect-timeout 8 https://nextsteppro.pl/ ; # -> timeout = dobrze

# Backup działa (ręczny test — zapisze świeży backup na GDrive i pingnie monitor)
sudo /usr/local/bin/nsp-backup.sh && sudo tail -8 /var/log/nsp-backup.log

# Monitor kopii jest podpięty (pusto = nieudany backup będzie cichy)
sudo grep -q '^HEALTHCHECK_URL=' /etc/nsp-backup.env && echo "monitor OK" || echo "BRAK MONITORA"

# Rotacja logu kopii jest wpięta
logrotate -d /etc/logrotate.d/nsp-backup 2>&1 | tail -3
```

---

## Pułapki (gotchas)

- **`rules.v4` NIE kopiować między serwerami** — zawiera host-specific nazwy mostków Docker (`br-...`). Firewall CF odtwarza reguły dynamicznie przez usługę systemd; `netfilter-persistent` trzyma tylko baseline INPUT.
- **NPM przed aplikacją** — frontend podpina się do sieci `first-aid-kit_default`, którą tworzy NPM (`external: true` w compose aplikacji).
- **Kopie idą na GDrive przez `rclone copy`, nigdy `sync`** — `sync` mirroruje lokalny katalog, więc lokalne przycinanie po 7 dniach kasowałoby też zdalne archiwum i 40-dniowa retencja nie mogłaby istnieć. Skutek uboczny: seed `/backups` na nowym serwerze przestał być krokiem krytycznym (pusty katalog nie kasuje już niczego zdalnie), ale nadal warto go zrobić, żeby mieć z czego odtwarzać lokalnie.
- **Cloudflare proxy ON** → cutover = zmiana rekordu A na nowe IP (TTL nieistotny, edge przełącza się od razu). Origin przyjmuje 443 tylko od Cloudflare (firewall).
- **A1 to ARM** — obrazy z GHCR muszą być multi-arch (CI z `platforms: linux/amd64,linux/arm64`).
- **Obraz A1 nie ma `cron`** domyślnie — `provision-server.sh` go instaluje.

---

## E. Druga kopia w Oracle Object Storage

Token Google Drive leży na serwerze i może kasować kopie. Do Oracle serwer ma tylko link, który
**dopisuje**: nie czyta, nie listuje i nie kasuje. Dodatkowo przez 39 dni kasowania odmawia sam magazyn.

Wszystko klika się w panelu Oracle, w tym samym regionie co serwer:

1. **Bucket:** Storage → Buckets → Create bucket. Nazwa `nsp-backup`, tier Standard, bez wersjonowania
   (wersjonowanie wyklucza blokadę kasowania), widoczność Private.
2. **Blokada kasowania:** bucket → Policies → Retention rules → Create rule. Time-bound, **39 dni**.
   ⚠️ **NIE zaznaczać „Enable retention rule lock”**: zamkniętej reguły nie cofnie nikt, także Oracle.
3. **Zgoda dla usługi:** Identity & Security → Policies → Create policy, w compartmencie root:
   `Allow service objectstorage-<region> to manage object-family in compartment <compartment>`
   (gdy bucket leży w root: `in tenancy`). Bez niej punkt 4 nie działa.
4. **Kasowanie po 40 dniach:** bucket → Policies → Lifecycle policy rules → Create rule. Target Objects,
   action Delete, **40 dni**, Enabled. Tyle obiecuje polityka prywatności.
5. **Link do zapisu:** bucket → Management → Pre-authenticated requests → Create. Target Bucket, dostęp
   **Permit object writes**, bez listowania, data ważności za kilka lat. ⚠️ Adres widać **tylko raz**.
6. **Na serwerze**, w `/etc/nsp-backup.env` (chmod 600), adres razem z końcowym `/o/`:
   `OFFSITE_URL="https://objectstorage.<region>.oraclecloud.com/p/…/n/…/b/nsp-backup/o/"`

- Link jest sekretem: kto go zna, może zapychać bucket. Dlatego w Billing → Budgets warto mieć
  alert na małą kwotę (darmowe jest 20 GB). Link unieważnia się w panelu
  (punkt 5), a kopie zostają.
- **Datę ważności linku wpisz do kalendarza** i do `EXPIRES` w `.github/workflows/cloudflare-ips.yml` (przypomina mailem 4 tygodnie wcześniej). Po niej każda kopia kończy się alarmem healthchecks.io.
- Konto Oracle ma mieć drugi składnik logowania: to ono jest teraz ostatnią linią.
