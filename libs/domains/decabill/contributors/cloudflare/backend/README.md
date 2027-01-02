# @decabill/cloudflare

DNS zones at Cloudflare.

## Terms

| Term       | Meaning                                                                             |
| ---------- | ----------------------------------------------------------------------------------- |
| Zone       | A domain at Cloudflare with its records                                             |
| Account id | Account in which new zones are created. Without it, only existing zones can be used |

## Special rules

- `CLOUDFLARE_ZONE_ID` and `DNS_BASE_DOMAIN` are not here. They belong to the host, which takes over the old zone with them.
- A customer account only ever sees zones of its own account id, even if its token can reach others.
