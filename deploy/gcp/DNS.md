# DNS for farmers.signalgod.com

Domain registrar: **GoDaddy** (`ns05.domaincontrol.com` / `ns06.domaincontrol.com`).

## Record to add

In GoDaddy → signalgod.com → DNS → Add:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| CNAME | `farmers` | `ghs.googlehosted.com.` | 1 hour |

Do **not** create an A record for `farmers` — Cloud Run needs the CNAME above for managed HTTPS.

## Verify

```bash
nslookup farmers.signalgod.com
curl -s https://farmers.signalgod.com/api/health
```

Certificate provisioning can take from a few minutes up to ~24h after DNS propagates.

## Current Cloud Run URL (works now)

https://sepordan-228804627873.us-central1.run.app
