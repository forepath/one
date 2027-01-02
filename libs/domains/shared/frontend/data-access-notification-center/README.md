# shared-frontend-data-access-notification-center

State and API of the consoles' notifications: toasts plus the notification center (bell in the top bar). Server events
are stored per user (30 days, at most 500): the center loads them on every (re)connect, and read / remove / clear go to
the API and sync live to the user's other tabs and devices. The console's own feedback (`NotifyService`) lives in the
current tab only.

## When to use what

| Situation                                                                                    | Use                                                                                            |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Something happened: an action succeeded or failed, a bulk result, a background result        | `NotifyService` (toast + history entry)                                                        |
| A person copies a text                                                                       | `ClipboardService.copy(text)`                                                                  |
| A person loads a file                                                                        | `DownloadService.save(request, fileName)`, which also reads the reason of the server on errors |
| Something is true right now: page could not load, profile incomplete, reconnecting, a secret | `fpc-alert flush` strip in place                                                               |
| An error next to an open form or dialog the user is about to retry                           | `fpc-alert flush` strip in the dialog                                                          |
| Field validation                                                                             | `fpc-form-field [error]`                                                                       |

## NotifyService

```typescript
const notify = inject(NotifyService);

notify.success($localize`:@@featureX-saved:Invoice saved`);
notify.error(error, { fallback: $localize`:@@featureX-saveFailed:The invoice could not be saved` });
notify.result(dbBulkSummary(result, labels)); // { tone, message } of bulk actions, null is ignored
notify.info(message, { title, link: { commands: ['/invoices', id] } });
```

- Toast lifetimes: success 5 s, info 7 s, warning 10 s, errors stay until closed. Hovering or focusing a toast pauses
  its countdown. At most four toasts show at once, the rest wait.
- Identical notifications within 10 s are merged into one entry with a counter (`dedupeKey` overrides the key).
- `desktop: true` raises an OS notification while the tab is hidden, when the user enabled desktop notifications in
  the notification center (server warnings and errors do this by default).
- Without the notification center state (`provideNotificationCenter()` of the feature library) every call is a no-op.

## Server events

`NOTIFICATION_CENTER_ENVIRONMENT` (`websocketUrl` of `socket/notifications`, tenant headers) and
`NOTIFICATION_CENTER_SOCKET_AUTH` connect the live channel. The shells connect it for signed-in users and disconnect
on sign-out. Events are rendered by the presenters of `@forepath/shared/frontend/feature-notification-center`.
`apiUrl` (+ optional `historyPath`, default `in-app-notifications`) enables the stored history
(`GET /in-app-notifications`, `POST /in-app-notifications/read`, `DELETE /in-app-notifications[/:id]`) and the
`notificationState` socket event keeps the tabs in sync.
