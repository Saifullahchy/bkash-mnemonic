# Extra sites

Caddy imports every `*.caddy` file in this folder (mounted at `/etc/caddy/sites`). Other projects on the
same server use it to add their own domains without editing the Caddyfile:

```bash
cp <project>/deploy/oracle/<project>.caddy ~/bkash-mnemonic/deploy/oracle/sites/
cd ~/bkash-mnemonic/deploy/oracle && docker compose restart caddy
```

Their containers must join the `offer-finder_default` Docker network so Caddy can reach them by name.
The `*.caddy` files belong to those projects and are ignored by Git here.
