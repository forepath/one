# shared-backend-util-webhook

HTTP delivery client, HMAC signing (`Forepath-Signature`), and authentication helpers for outbound webhooks.

## Exports

- `WebhookHttpClient` — POST/GET delivery with auth headers or query params. Connections go through `sendPinnedWebhookRequest`: `node:http(s)` with a `lookup` that rejects private / loopback answers and pins the socket to the validated addresses (no DNS rebinding between check and connect), no redirects, 8 KiB bounded response read, generic error messages for DNS / network failures
- `createPublicAddressLookup` / `sendPinnedWebhookRequest` — the pinned transport
- `WebhookSignatureService` — `sign` / `signWithSecrets` (one `v1=` per active secret during a signing-secret rotation overlap) and `verify` (accepts any matching `v1`)
- `assertSafeWebhookUrlOrThrow` / `validateWebhookUrlWithDnsOrThrow` / `assertWebhookAddressesArePublic` — SSRF guards; private targets and plain HTTP only when `NODE_ENV` is explicitly `development` / `test`
- `assertProductionWebhookEscapeHatchesDisabled` — exits when `WEBHOOK_ALLOW_INTERNAL_HOST` / `WEBHOOK_ALLOW_INSECURE_HTTP` are set in a production-like run (unset `NODE_ENV` included)
- `applyWebhookAuth` / `assertWebhookAuthCompatible` — auth type validation and application

## Tests

`nx run shared-backend-util-webhook:test`
