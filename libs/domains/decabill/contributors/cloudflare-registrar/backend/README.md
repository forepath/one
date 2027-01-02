# @decabill/cloudflare-registrar

Domains of the Cloudflare Registrar.

## Terms

| Term       | Meaning                                                               |
| ---------- | --------------------------------------------------------------------- |
| Account id | Account in which domains are registered. The token needs access to it |

## Special rules

- Only domains. Zones belong to [`@decabill/cloudflare`](../../cloudflare/backend/README.md), which has a token of its own.
- Cloudflare Registrar requires the name servers of Cloudflare.
