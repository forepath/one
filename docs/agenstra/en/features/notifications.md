<!-- nav: Notifications -->

# Notifications

How the agent console tells you what happened: short toasts for every result and event, and a notification center that keeps server events for 30 days.

## Toasts and the notification center

- **Toasts** appear at the top right below the top bar. Successes close after 5 seconds, infos after 7, warnings after 10; errors stay until you close them. Hovering or focusing a toast pauses its countdown. At most four toasts show at once, further ones wait. A toast with a target has an **Open** button.
- **Notification center**: the bell in the top bar (`bi-bell`) shows the number of unread notifications and opens a sidebar on the right with everything this tab showed as a toast, newest first. Search, a type filter (errors, warnings, successes, info) and **Unread only** narrow the list; entries can be opened, removed, marked as read or cleared.
- **Server events are stored per user**: every event from the server (see [Live events](#live-events)) is kept for 30 days, at most 500 per user (older ones are dropped). Events you missed while signed out appear after the next sign-in. Read, removed and cleared entries are synchronized live across all your tabs and devices.
- **Own feedback stays in the tab**: toasts of your own actions in the console (for example "Workspace saved" or a failed save) are kept in memory of the current tab only. Reloading, signing out or closing the tab clears them; other tabs keep their own. Identical notifications within 10 seconds are merged into one entry with a counter.
- The notification center, the to-dos ([Action Center](./action-center.md)) and other right-hand sidebars share the space: the one opened last closes the other.
- Inline messages stay where they describe a state (a page that could not load, a lost connection, a one-time secret) and next to forms or dialogs you are filling in.

## Desktop notifications

The switch **Desktop notifications** at the bottom of the notification center enables system notifications for warnings and errors from the server while the tab is in the background or the window has no focus. Enabling it asks the browser for permission; if notifications are blocked for the site, the switch explains how to allow them. The setting applies to the current tab. In the desktop app, clicking a system notification brings the window to the front and opens the target.

## Live events

Besides the console's own feedback, the agent controller pushes events over the Socket.IO namespace `socket/notifications` (see [WebSocket Communication](./websocket-communication.md)). Members of a workspace receive its events; admins and managers receive the events of all workspaces and the platform events.

| Event                                                                | Shown as                                               | Who                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------- |
| `chat_plan.executed` / `chat_plan.failed`                            | Success / error                                        | The user who created the plan          |
| `deployment_run.completed`                                           | Success, error (failed, timed out), warning (canceled) | The user who started the run           |
| `agent_task_run.completed`                                           | Error (failed), success (manual runs)                  | Workspace members, admins and managers |
| `ticket_automation_run.completed`                                    | Success, error, warning (escalated)                    | Workspace members, admins and managers |
| `agent_handoff.delivery_failed`                                      | Error                                                  | Workspace members, admins and managers |
| `egress.blocked`                                                     | Warning (at most 3 per 10 minutes per environment)     | Workspace members, admins and managers |
| `egress.guard_failed`, `egress.policy_failed`                        | Error                                                  | Workspace members, admins and managers |
| `egress.policy_applied` after a failed policy                        | Success                                                | Workspace members, admins and managers |
| `agent.session_failed`, `agent.sandbox_creation_failed`              | Error                                                  | Workspace members, admins and managers |
| `agent_config.sync_failed`, `graph.build_failed`                     | Error / warning                                        | Workspace members, admins and managers |
| `import_config.run_failed` / recovered `import_config.run_completed` | Error (at most hourly) / success                       | Admins and managers                    |
| `isolation.*_unavailable`, `isolation.baseline_failed`               | Warning / error                                        | Admins and managers                    |
| `isolation.*_available` after `isolation.*_unavailable`              | Success                                                | Admins and managers                    |
| `client.deprovision_failed`, `connection.test_failed`                | Error                                                  | Admins and managers                    |
| `provider.notice`                                                    | As sent by the provider                                | Workspace members, admins and managers |
| New chat message in another environment                              | Info with a link to the chat                           | The signed-in user                     |

Events carry ids, names, statuses and counts only (no prompts, chat content, URLs or error texts). Each event is stored once with one entry per recipient (resolved when it is published: users who gain access later do not get past events); [webhooks](./webhooks.md), emails and the action center keep their own delivery.

## Resolution

Problem notifications stay open until their cause clears. When it does, the stored notification is marked **Resolved** (and read) for every recipient, live in all open tabs, and the console shows it muted with a "Resolved" badge. A "back to normal" success is sent only when something was open, so repeated successes stay quiet.

| Problem                                                    | Resolved by                                                                  |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `isolation.sandbox_unavailable` (also `_kvm_`, `microvm_`) | The matching `isolation.*_available` of the same workspace                   |
| `import_config.run_failed`                                 | The next successful run of the same import configuration                     |
| `egress.policy_failed`                                     | The next applied policy of the same environment                              |
| `agent_task_run.completed` (failed)                        | The next successful run of the same task                                     |
| `deployment_run.completed` (failed, timed out)             | The next successful run of the same pipeline                                 |
| `ticket_automation_run.completed` (failed, timed out)      | The next successful automation run on the same ticket                        |
| `provider.notice` (warning, error)                         | `notify.resolve` of the provider (see [Provider notices](#provider-notices)) |

## History API

The notification center loads the stored history over REST (prefix `/api`). The endpoints always act on the signed-in user's own history; every signed-in user has one. Console sessions and personal access tokens are accepted (PAT scopes `notifications:read` / `notifications:write`); the static API key / client certificate is rejected (403).

| Method   | Path                         | Scope                 | Purpose                                                                                                                 |
| -------- | ---------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/in-app-notifications`      | `notifications:read`  | Newest first: `?limit=1..200` (default 100), `?before=<ISO time>` for older pages; `{ items, unreadCount, nextBefore }` |
| `POST`   | `/in-app-notifications/read` | `notifications:write` | Mark as read: `{ "ids": ["<uuid>", ...] }` (at most 500) or `{ "all": true }`                                           |
| `DELETE` | `/in-app-notifications/:id`  | `notifications:write` | Remove one entry (other recipients keep theirs)                                                                         |
| `DELETE` | `/in-app-notifications`      | `notifications:write` | Clear the whole history                                                                                                 |

Each item is the event (`id`, `type`, `severity`, `occurredAt`, `params`, `source`, `defaultMessage?`) plus `readAt` (`null` while unread) and `resolvedAt` (`null` while the condition is open or the event is no problem). Changes are pushed to all the user's sockets as `notificationState` (`{ action: "read" | "read_all" | "removed" | "cleared" | "resolved", ids? }`, see [WebSocket Communication](./websocket-communication.md)).

Retention is configured on the agent controller (see [Environment Configuration](../deployment/environment-configuration.md)):

| Variable                             | Description                                                | Default |
| ------------------------------------ | ---------------------------------------------------------- | ------- |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | Days a stored notification is kept (cleanup every 6 hours) | `30`    |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | Stored notifications per user; older ones are dropped      | `500`   |

## Provider notices

[Dynamic provider plugins](./dynamic-provider-plugins.md) (provisioning and context import providers) receive an optional `notify` sink in their call context:

```typescript
context.notify?.({
  code: 'quota_low', // published as <providerKey>.<code>
  severity: 'warning', // success | info | warning | danger
  params: { remaining: 2 }, // primitives only
  defaultMessage: { en: 'Only 2 servers left in the project quota.', de: 'Nur noch 2 Server im Projektkontingent.' },
});
```

The controller decides the recipients (the workspace of the call, otherwise admins and managers), limits notices to 20 per minute and provider and workspace, and publishes them as the webhook event `provider.notice` as well. The console shows the plain-text default message in the user's language; texts are never rendered as HTML.

Warning and error notices stay open until the provider resolves them (same code, same workspace):

```typescript
context.notify?.resolve?.({
  code: 'quota_low',
  recovery: { defaultMessage: { en: 'The project quota is sufficient again.', de: 'Das Projektkontingent reicht wieder.' } },
});
```

Only when an open notice was resolved, the optional recovery is shown as a success and the webhook event `provider.notice_resolved` is published.
