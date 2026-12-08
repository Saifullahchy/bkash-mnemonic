# Deploy on Oracle Cloud (Always Free) with dellly.com subdomains

Everything runs on one Oracle VM with Docker. [Caddy](https://caddyserver.com) sits in front and gets
free HTTPS certificates by itself.

| Address                               | Service       |
| ------------------------------------- | ------------- |
| `https://mnemonic.dellly.com`         | Offer site    |
| `https://control-mnemonic.dellly.com` | Admin panel   |
| `https://api-mnemonic.dellly.com`     | API (backend) |

The names are set in `.env` (`WEB_DOMAIN`, `ADMIN_DOMAIN`, `API_DOMAIN`). MongoDB stays on Atlas and
images on ImageKit.

**How updates flow:** you push to `main` → GitHub Actions builds the three Docker images
([`.github/workflows/docker-images.yml`](../../.github/workflows/docker-images.yml)) and stores
them on GitHub → the server downloads and runs them. The free `E2.1.Micro` server (1 GB) can run the
sites but not build them, which is why GitHub does the building.

You need: the Oracle account, access to the DNS of dellly.com, your MongoDB Atlas connection string
and the ImageKit private key.

---

## 1. Create the server (Oracle console)

1. **☰ → Compute → Instances → Create instance**.
2. **Image:** **Canonical Ubuntu 24.04** (not Minimal, not Oracle Linux).
3. **Shape:** **VM.Standard.E2.1.Micro** (_Always Free-eligible_). Other shapes cost money after the
   trial. If you get an Ampere **A1** instead, that works too: use `./deploy.sh --build` in step 7.
4. **Networking:** create a new VCN with a **public** subnet.
5. **SSH keys:** _Generate a key pair for me_ → **Save private key**.
6. **Create**, and wait for **Running**.

## 2. Give it a public IP

If the public IP switch was locked during creation: instance → **Networking** → the VNIC →
**IP administration** → on the private IP row **⋮ → Edit** → **Ephemeral public IP** → **Update**.

## 3. Open ports 80 and 443

**Networking → Virtual cloud networks →** your VCN **→ Security → Default Security List → Security
rules → Add Ingress Rules**:

| Source CIDR | IP Protocol | Destination Port Range |
| ----------- | ----------- | ---------------------- |
| `0.0.0.0/0` | TCP         | `80`                   |
| `0.0.0.0/0` | TCP         | `443`                  |

Keep the existing port 22 rule: it is how you log in. (The VM's own firewall is opened in step 7.)

## 4. DNS for dellly.com

Three **A** records pointing at the server's public IP:

| Type | Name               | Value         |
| ---- | ------------------ | ------------- |
| A    | `mnemonic`         | `<PUBLIC_IP>` |
| A    | `control-mnemonic` | `<PUBLIC_IP>` |
| A    | `api-mnemonic`     | `<PUBLIC_IP>` |

**On Cloudflare, set them to _DNS only_ (grey cloud).** Caddy needs to reach Let's Encrypt directly,
and visitor IPs (used to count unique opens) are read from the direct connection.

## 5. Allow the server in MongoDB Atlas

Atlas → **Network Access → Add IP Address** → the server's public IP.

## 6. Build the images on GitHub (once, then automatic)

1. Merge this setup into `main` and push. GitHub → **Actions** → **Docker images** runs (about 5–10
   minutes the first time). It can also be started by hand there with **Run workflow**.
2. When it's green, make the three images public so the server can download them without a password:
   GitHub → your profile → **Packages** → `bkash-mnemonic-api` → **Package settings** →
   **Change visibility → Public**. Repeat for `bkash-mnemonic-web` and `bkash-mnemonic-admin`.
   (They contain only code that is already public in this repository; no secrets.)

If you use other domains than the ones above, first add a repository variable **WEB_DOMAIN**
(**Settings → Secrets and variables → Actions → Variables**) with the offer site's domain, then run
the workflow again: that domain is built into the images.

## 7. Install and start (on the server)

From your Mac:

```bash
chmod 400 ~/Downloads/ssh-key-*.key
```

```bash
ssh -i ~/Downloads/ssh-key-*.key ubuntu@<PUBLIC_IP>
```

On the server:

```bash
git clone https://github.com/Saifullahchy/bkash-mnemonic.git
cd bkash-mnemonic
bash deploy/oracle/setup-server.sh
exit
```

Log in again (so Docker works without `sudo`), then:

```bash
cd bkash-mnemonic/deploy/oracle
./make-env.sh
nano .env
```

Fill in `MONGODB_URI` and `IMAGEKIT_PRIVATE_KEY`. Save with **Ctrl+O, Enter, Ctrl+X**. The five
secrets are already generated. Then start everything:

```bash
./deploy.sh
```

On an Ampere A1 server (4 GB+ memory) you can skip step 6 and use `./deploy.sh --build` instead.

The first visit to each address can take a few seconds while Caddy gets its certificate.

## 8. Create the first admin

On the server, in `deploy/oracle`:

```bash
read -rsp "Admin password (12+ characters): " ADMIN_PASSWORD; echo
docker compose run --rm --no-deps \
  -e ADMIN_EMAIL=you@dellly.com -e ADMIN_NAME="Your Name" -e ADMIN_PASSWORD="$ADMIN_PASSWORD" \
  api node dist/scripts/createAdmin.js
unset ADMIN_PASSWORD
```

Sign in at `https://control-mnemonic.dellly.com`.

## 9. Check

- [ ] `https://api-mnemonic.dellly.com/ready` answers `"status":"ready"`
- [ ] The offer site loads; you can sign in to the admin panel
- [ ] A banner uploaded in the admin shows on the offer site
- [ ] A share link opened from Wi-Fi and from mobile data counts twice

## Updating

Push to `main`, wait for the **Docker images** workflow to finish, then:

```bash
ssh -i ~/Downloads/ssh-key-*.key ubuntu@<PUBLIC_IP>
cd bkash-mnemonic && git pull && deploy/oracle/deploy.sh
```

## Login by SMS code (OTP)

Off by default: visitors log in with their phone number alone. To turn it on:

1. In the BulkSMSBD panel, whitelist the server's public IP. Without this every login fails
   with "We couldn't send the code right now".
2. On the server, `nano deploy/oracle/.env` and set `OTP_ENABLED=true`, `BULKSMSBD_API_KEY`
   and `BULKSMSBD_SENDER_ID` (add the three lines if your `.env` is older than this section).
3. `deploy/oracle/deploy.sh`

The SMS texts and their language are edited in the admin panel under **OTP SMS**. To turn it
off again, set `OTP_ENABLED=false` and run `deploy.sh`.

## Everyday commands (in `deploy/oracle`)

| What                | Command                             |
| ------------------- | ----------------------------------- |
| Status              | `docker compose ps`                 |
| Logs of everything  | `docker compose logs -f --tail=100` |
| Logs of one service | `docker compose logs -f api`        |
| Restart one service | `docker compose restart web`        |
| Memory use          | `docker stats --no-stream`          |
| Stop everything     | `docker compose down`               |

Containers restart by themselves after a crash or a server reboot.

## Troubleshooting

| Problem                                          | Fix                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `deploy.sh` says "denied" or "unauthorized"      | The images aren't public yet (step 6.2)                                                     |
| Site doesn't load at all                         | Step 3 (Security List) missing, or DNS not pointing at the IP yet                           |
| Browser shows a certificate error                | DNS was wrong or proxied when Caddy started: fix it, then `docker compose restart caddy`    |
| `docker compose logs caddy` mentions "challenge" | Same as above; with Cloudflare use _DNS only_                                               |
| API keeps restarting                             | `docker compose logs api`: usually `MONGODB_URI` wrong or Atlas doesn't allow the IP        |
| "We couldn't load the offers"                    | API down: `docker compose logs api`                                                         |
| Share links show the wrong domain                | The images were built with another WEB_DOMAIN (step 6)                                      |
| Very slow, or services restart randomly          | Out of memory on the 1 GB server: `free -h`; check that swap is on (`setup-server.sh` adds it) |

Never commit `deploy/oracle/.env`; it is git-ignored. Keep a copy of it in a password manager:
losing `FINGERPRINT_SALT` or the session secrets logs everyone out and resets duplicate detection.
