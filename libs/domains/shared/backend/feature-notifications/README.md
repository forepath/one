# shared-backend-feature-notifications

Shared NestJS module for tenant- or instance-scoped webhook notification endpoints, async delivery via BullMQ, optional transactional email delivery, and admin webhook CRUD.

## Registration

```typescript
NotificationsModule.register({
  applicationId: 'decabill',
  eventCatalog: BILLING_NOTIFICATION_EVENTS,
  scopeMode: 'tenant_id',
  controllerPath: 'admin/billing/webhooks',
  queueName: 'billing',
  resolveScopeKey: () => getTenantIdOrDefault(),
  assertAdmin: (req) => assertBillingAdmin(req),
  email: {
    templateRoots: resolveBillingEmailTemplateRoots(),
    emailEventCatalog: BILLING_EMAIL_EVENTS,
    subjectRegistry: BILLING_EMAIL_SUBJECTS,
    companyName: resolveEmailCompanyName(),
    companyFrom: resolveEmailCompanyFrom(),
  },
});
```

Company brand fields resolve from `EMAIL_COMPANY_*` with `BILLING_ISSUER_*` fallback (see `resolveEmailCompanyFrom`).

## In-app channel (toasts + notification center)

Live events for the consoles, separate from webhooks and email (which keep their own routing). Server events are also
stored per recipient (`InAppNotificationStoreService`, with a product `IN_APP_NOTIFICATION_RECIPIENT_RESOLVER`): the
event once, one row per user with its read state; 30 days and at most 500 per user by default
(`IN_APP_NOTIFICATION_RETENTION_DAYS`, `IN_APP_NOTIFICATION_MAX_PER_USER`). Read / remove / clear changes are pushed to
all sockets of the user (`notificationState`).

- `InAppNotificationsModule.register({ applicationId })` (global): `InAppNotificationRelayService` and
  `InAppNotificationBusService` (Valkey pub/sub between API replicas, workers and schedulers; in-process without a
  key-value store).
- `relay.publish({ scopeKey, rooms }, { type, severity, params, source?, defaultMessage? })`: rooms are product room
  names (`user:<id>` is joined for every socket automatically). Params are sanitized (primitives only, strings capped,
  control characters removed), `defaultMessage` is plain text per language (`en`, `de`) for events without a console
  presenter. `publishLimited(rateKey, ...)` caps chatty sources (module notices: 20 per minute and key).
  `refreshUser(scopeKey, userId)` makes every API process recompute that user's rooms.
- Resolution: problem events carry `resolveKey` (`^[a-z0-9][a-z0-9_.:-]{0,199}$`, lowercased; origins kept apart, e.g.
  core `<event>:<id>`, `module:<moduleKey>:<code>:<target>`, `provider:<code>:<target>`).
  `relay.resolve(scopeKey, resolveKey, recovery?)` marks the open stored copies resolved and read for all recipients
  (`notificationState` action `resolved`) and sends `recovery` only when something was open. The resolution is
  recorded (`in_app_notification_resolutions`), so a problem stored after its resolution (concurrent relays, another
  process) is stored resolved; stores of the same key in the same process are awaited first.
- `InAppNotificationGatewayBase`: products subclass it (`socket/notifications`) and authenticate the handshake
  (interactive sessions only). Rooms are joined on the server only; the gateway accepts no inbound events, re-validates
  sessions every 60 s and disconnects sessions that lost access.

## Exports

- `NotificationsModule` — dynamic module with webhook + optional email channel
- `NotificationDispatcherService` — matches endpoints and enqueues `webhook-deliver` jobs
- `EmailNotificationDispatcherService` — enqueues `email-deliver` jobs (when `email` options set)
- `EmailDeliveryService` — renders Handlebars templates and sends via nodemailer
- `WebhookEndpointService` / `WebhookDeliveryService` — admin CRUD and HTTP delivery
- `InAppNotificationsModule`, `InAppNotificationRelayService`, `InAppNotificationGatewayBase` — live in-app channel

## Migrations

Shared migrations live in `src/lib/migrations/` and are compiled into both Decabill and Agenstra deploy artifacts via each app’s `compile-migrations` target (same pattern as identity `util-auth` migrations).

## Tests

`nx run shared-backend-feature-notifications:test`
