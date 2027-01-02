<!-- nav: Webhooks -->

# Webhooks (Agenstra)

Outbound webhook notifications let instance administrators register HTTPS endpoints that receive structured controller events.

## Access

- **Admin UI:** `/webhooks` in the agent console
- **REST API:** `/admin/webhooks` (admin role or API key)
- **Scope:** Endpoints are instance-wide (`scope_key = instance`). Optional `client_id` on an endpoint limits delivery to events for that workspace.

## Console

The webhook page of the agent console lists the endpoints with their state, method and number of subscribed events; row actions (deliveries, test, edit, rotate signing secret, enable / disable, copy ID, delete) live in the row's context menu.

- **Readable event names:** the event picker of the create / edit dialog shows each event with a readable name, a one-sentence description and the raw event type (for example `ticket.comment.created`) underneath. The search matches the name, the description and the raw type. Deliveries and test results show the readable name; hover it for the raw type. Event types the console does not know yet are shown with a name derived from the type.
- **Signing secret rotation:** **Rotate signing secret** in the row's context menu asks how long the old secret keeps working (immediately, 1 hour, 24 hours (default) or 7 days). During that overlap every delivery is signed with both secrets. The new secret is shown once with a copy button, together with the date until which the old secret stays valid; it cannot be displayed again after the dialog is closed.
- **Changes at the same time:** if somebody else has changed the webhook in the meantime, the console shows both versions before anything is saved. API clients send the `version` of the webhook in the header `X-Entry-Version` and get 409 with the saved webhook; without the header the last change wins.

## Authentication modes

Same as Decabill: `none`, `authorization`, `custom_header`, or `query_param` (GET only). Deliveries include `Forepath-Signature` HMAC headers.

## Signatures and secret rotation

Every delivery carries `Forepath-Signature: t=<unix seconds>,v1=<hex>`, where `v1` is HMAC-SHA256 with the endpoint's signing secret over `<t>.<raw request body>`. Verify it with a constant-time comparison and reject timestamps older than a few minutes.

The signing secret is shown once, when the endpoint is created. To replace it, use **Rotate signing secret** in the console (see [Console](#console)) or call `POST /admin/webhooks/{id}/rotate-secret` (scope `webhooks:admin`, admin role). The response contains the new `signingSecret` (again shown only once) and `previousSigningSecretExpiresAt`:

- During the overlap window (`overlapHours`, default 24, maximum 168) deliveries carry one `v1=` signature per active secret, newest first (`t=...,v1=<new>,v1=<old>`). Accept a delivery when **any** `v1` value matches the secret you hold, then switch your receiver to the new secret at any time inside the window.
- `{ "overlapHours": 0 }` revokes the old secret immediately (use it after a leak).
- Rotating again during an overlap replaces the older previous secret.

## Delivery safety

Webhook URLs must use HTTPS and resolve to public addresses. The delivery client connects only to addresses that passed this check at connect time (no second DNS lookup between check and connection, so DNS rebinding cannot redirect a delivery to an internal host), never follows redirects, and stores at most 8 KiB of the receiver's response. DNS and network errors are recorded with a generic message; details stay in the server logs. Private / loopback targets and plain HTTP are only allowed when `NODE_ENV` is explicitly `development` or `test`.

## Event naming

Event types follow one convention across all Forepath applications (Stripe / Standard Webhooks style, see [Webhook event naming](../../../forepath/features/webhook-events.md)). The notification module checks it at startup:

- `<resource>.<action>`, for example `ticket.created`, `agent.deleted`
- `<resource>.<child>.<action>` only when `<child>` is a dependent record with its own id, for example `ticket.comment.created`, `search.document.sync_failed`
- Lowercase `snake_case` segments, two or three segments in total
- `<resource>` is the singular form of the matching PAT scope resource (`tickets:read` → `ticket.*`, `agents:read` → `agent.*`, `knowledge:read` → `knowledge_node.*`)
- `<action>` is a past-tense verb (`created`, `updated`, `deleted`, `failed`) or the resulting state (`available`). Attribute changes use `<noun>_<verb>` (`chat_failed`, `isolation_overridden`)
- Modes, kinds and plugin keys are never a segment. They are payload fields (`ownerType`, `level`, `mode`)
- The same concept uses the same event type in every application. Identity (`user.*`), application updates (`application.*`), search (`search.*`), tickets (`ticket.*`, `ticket.comment.created`) and attachments (`attachment.*`) are shared with Decabill.

### Renamed events

Migration `UnifyAgenstraWebhookEventNames1793800000000` rewrites stored endpoint subscriptions and the delivery log. Receivers that switch on `type` must accept the new names:

| Previous                                                            | Current                                                                                        |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `agent.chat.failed`                                                 | `agent.chat_failed`                                                                            |
| `agent.isolation_override`                                          | `agent.isolation_overridden`                                                                   |
| `environment.created`, `environment.updated`, `environment.deleted` | `environment_variable.created`, `environment_variable.updated`, `environment_variable.deleted` |

In Agenstra, "environment" means the agent environment itself. The old `environment.*` events described environment **variables**, so they were renamed.

## Event envelope

```json
{
  "id": "uuid",
  "object": "event",
  "type": "ticket.created",
  "application": "agenstra",
  "tenant_id": null,
  "client_id": "workspace-uuid",
  "data": { "object": {} }
}
```

## Event catalog

Events are published from the **agent-controller** service after proxied operations complete or when realtime chat traffic is observed.

### Workspace and tickets

- `client.created`, `client.updated`, `client.deleted`
- `client.deprovision_failed`: deleting a provisioned workspace could not delete its server at the provider (`reason`: `provider_unavailable` or `delete_failed`). The workspace is still deleted; the server may keep running and must be removed at the provider
- `ticket.created`, `ticket.updated`, `ticket.deleted`
- `ticket.comment.created`
- `attachment.created`, `attachment.deleted`: a file was attached to or removed from a ticket, knowledge page or chat (`ownerType` is `ticket`, `knowledge_page` or `chat`)
- `knowledge_node.created`, `knowledge_node.updated`, `knowledge_node.deleted`: a knowledge folder or page was created, changed (title, parent, order, content) or deleted. This includes external imports and duplicates. Page `content` is never included
- `knowledge_relation.created`, `knowledge_relation.deleted`: a page or ticket was linked to (or unlinked from) a page, folder or ticket, including links created by external imports
- `chat_plan.created`, `chat_plan.updated`, `chat_plan.executed`, `chat_plan.failed`, `chat_plan.canceled`: a chat plan was started, edited (by a user or the agent), executed, failed or was cancelled. Prompt, plan markdown, summary and failure message are never included
- `graph.build_failed`: the workspace graph snapshot could not be built (the previous graph stays available). The error text is never included

**Cascades:** Deleting a workspace (`client.deleted`) or an agent environment (`agent.deleted`) removes its tickets, knowledge nodes, relations, plans, tasks, chat sessions and other child records without publishing a delete event per child record. Treat the parent delete event as the delete of everything below it.

**Subtasks:** Subtasks are tickets with a `parentId`. Adding a subtask publishes `ticket.created` (payload includes `parentId`). Removing a subtask publishes `ticket.deleted`. Reparenting publishes `ticket.updated` with the new `parentId`. The parent ticket does **not** receive a separate event when children change.

**Other ticket changes:** External imports publish `ticket.created` / `ticket.updated`, applying an AI-generated description and status changes made by ticket automation (run start, success, failure, cancellation) publish `ticket.updated`. Moving a ticket tree to another workspace publishes `ticket.updated` for every moved ticket, delivered to the target workspace, with `previousClientId` set to the source workspace.

**Comments:** Adding a comment publishes `ticket.comment.created`. Comments cannot be updated or deleted via the API, so there are no update/delete comment events.

### Deployments

- `deployment_workflow.created`, `deployment_workflow.updated`, `deployment_workflow.deleted`: a workspace deployment workflow was created, changed (including enable / disable) or deleted, by a console user or by an environment managing its own workflows (`createdBy` / `updatedBy`: `user` or `agent`, `createdByAgentId`). `approvalStatus` (`approved` / `pending`) and `approvedAt` show whether runs can be started; an admin approving a pending workflow publishes `deployment_workflow.updated` (there is no separate approval event; scheduled task approvals likewise publish `agent_task.updated`). `defaultInputs` are never included
- `deployment_run.created`: a deployment run was triggered through Agenstra (console, API or an environment through the `agenstra` MCP server; `triggeredBy` is `user` or `agent`)
- `deployment_run.completed`: a tracked run (including `external` runs synced from the provider while still active) changed to `completed`; `conclusion` holds the result (`success`, `failure`, `cancelled`, ...). Runs imported already completed do not publish it

Run payloads never include run `inputs`, logs or connection credentials.

### Connections and imports

- `connection.created`, `connection.updated`, `connection.deleted`: an instance-wide connection was created, changed or deleted (`kind`: `deployment` for CI/CD providers, `atlassian` for Atlassian sites; `provider` names the provider)
- `connection.test_failed`: a connection test failed (the test message is never included)
- `import_config.created`, `import_config.updated`, `import_config.deleted`: an external import configuration of a workspace was created, changed (including enable / disable) or deleted
- `import_config.run_completed`, `import_config.run_failed`: an import run of the configuration ended without or with an error (`hasError`; the error text is never included)

Connection events are instance-wide (no `client_id`). Credentials, base URLs, labels, JQL / CQL queries and board or space keys are never included.

### Scheduled tasks, handoffs and ticket automation

- `agent_task.created`, `agent_task.updated`, `agent_task.deleted`: a scheduled agent task was created, changed (including enable / disable and approval) or deleted, by a console user, an API client or the environment itself (`createdByType` / `updatedByType`: `user` or `agent`). `approvalStatus` (`approved` / `pending`) shows whether it can run. The task title and prompt are never included
- `agent_task_run.created`: a task run started (`trigger` is `schedule` or `manual`)
- `agent_task_run.completed`: a task run ended; `status` is `succeeded` or `failed` (`failed: true`), including runs failed because they timed out or waited too long for a handoff. Output, transcript and failure text are never included
- `agent_handoff.created`: an agent handed work to another agent of the workspace (from a chat or a task run)
- `agent_handoff.completed`: the handoff ended; `status` is `completed` (the target answered) or `failed` (target error, timeout, or the task run stopped waiting)
- `agent_handoff.delivery_failed`: the response could not be delivered where the handoff was made (chat deleted, task run ended, delivery attempts exhausted)
- `ticket_automation_run.created`: an autonomous ticket run started
- `ticket_automation_run.completed`: the run ended; `status` is `succeeded`, `failed`, `timed_out`, `escalated` or `cancelled` (with `failureCode` / `cancellationReason`)

Handoff payloads carry ids, status, depth and timestamps only, never the title, message or response. Automation run payloads never include the run summary or step output.

### Agents (environments)

- `agent.created`, `agent.updated`, `agent.deleted`: an agent environment was created, updated or deleted through the controller
- `agent.started`, `agent.stopped`, `agent.restarted`: the environment container was started, stopped or restarted through the controller
- `agent.autonomy_updated`: the ticket automation (autonomy) settings of an environment were saved (`changed` lists the setting names, never the limits)
- `agent.session_failed`: the agent runtime session failed
- `agent.permission_denied`: the agent was denied a permission
- `agent.chat_failed`: a chat turn failed (`CHAT_ERROR`)

Agent payloads never include the generated agent password, git remote URLs or chat contents.

### Chat, filters and egress

- `chat_message.created`, user or agent chat message in a workspace session (payload may include `chatId`)
- `chat_session.created`, `chat_session.updated`, `chat_session.deleted` — user-visible chat session lifecycle for an agent environment
- `message_filter.triggered`, a message filter dropped, rewrote or flagged a message (renamed from `filter_rule.triggered`)
- `agent_config.updated`, an agent configuration layer was saved (global, workspace or environment), a configuration layer file was created, written or deleted (`changedFiles`), or an MCP server was authorized or its authorization removed (`secretKeysChanged: ["mcp:<server>"]`)
- `agent_config.sync_failed`, applying the configuration (`target: "config"`) or a layer file (`target: "files"`) to an environment failed (not for deferred retries while the environment is unavailable). Published once per distinct error, with a generic `code` only
- `egress.blocked`, `egress.observed`, egress guard blocked a request or would have blocked it in `monitor` mode (summarized per ingestion run)
- `egress.guard_failed`, an egress guard sidecar reported an error
- `egress.policy_applied`, `egress.policy_failed`, an egress policy bundle was activated or rejected (last known good stays active)

### Container isolation

- `isolation.sandbox_available`, the sandboxed (gVisor) isolation level of a workspace host became ready
- `isolation.sandbox_unavailable`, the sandboxed level of a workspace host was ready and is not anymore (probe failed, runtime removed or disabled)
- `isolation.sandbox_kvm_available`, the sandboxed-kvm (gVisor on KVM) isolation level of a workspace host became ready
- `isolation.sandbox_kvm_unavailable`, the sandboxed-kvm level of a workspace host was ready and is not anymore (probe failed, KVM or runtime removed, or disabled)
- `isolation.microvm_available`, the microvm (KVM microVM) isolation level of a workspace host became ready
- `isolation.microvm_unavailable`, the microvm level of a workspace host was ready and is not anymore (probe failed, KVM or microVM image unavailable, or disabled)
- `isolation.baseline_failed`, the standard (`runc`) baseline of a workspace host failed; the host cannot run environments
- `agent.isolation_overridden`, an environment was created with a weaker isolation level than recommended (confirmed user choice)
- `agent.sandbox_creation_failed`, a sandboxed, sandboxed-kvm or microvm environment could not be started (never retried on a weaker runtime)

Host transitions are detected against the controller's last stored capability snapshot and published once per transition. See [Container Isolation Levels](./container-isolation.md).

### Agent environment variables

- `environment_variable.created`, `environment_variable.updated`, `environment_variable.deleted`

Environment payloads include variable **name** and metadata only; secret **values are never included**.

### Identity and workspace membership

- `user.created`, `user.updated`, `user.deleted`. Locking, unlocking and resetting a user's authenticator or security keys publish `user.updated` with `changed` (`["locked"]`, `["unlocked"]`, `["totp_reset"]` or `["webauthn_reset"]`) and without the email
- `mcp.settings_updated`: an administrator changed the settings of the [MCP server](./mcp-server.md)
- `client_user.created`, `client_user.deleted`

### Settings

- `setting.updated`, `setting.deleted`: a setting override was saved or reset (`layer`: `instance` for console system settings, `workspace` for workspace configuration overrides with `clientId`). Values are never included, also not for non-secret settings; `isSecret` marks credentials

### Application updates

Webhook-only (no email). Emitted by the agent-controller update-check job and instance heartbeats:

- `application.update_available` — a newer GitHub release was detected versus the previously stored latest
- `application.update_check_failed` — GitHub Releases API unreachable or returned an error
- `application.instance_outdated` — after a successful check, an instance transitioned to `update_available`
- `application.dependency_health_changed` — Valkey, queue, or database health flipped for a tracked instance

See [Application updates](./application-updates.md).

### Action center events

Webhook-only (no email). Emitted when an admin silences a to-do for everyone in the [Action Center](./action-center.md) or lifts such a silence (personal silences are not published):

- `action_center.silence.created` — a type or record was silenced for everyone (or its end changed)
- `action_center.silence.removed` — a silence was lifted

Payload: `{ silenceId, itemType, itemId, audience: "everyone", until, actorUserId }` (`itemId` / `until` are `null` for a whole type / until lifted).

### Search index

- `search.reindex.started`, `search.reindex.completed`, `search.reindex.failed`: the OpenSearch reindex coordinator ran (`failed` also fires per failed batch, with `entityType` and `offset`)
- `search.document.sync_failed`: a single document could not be written to or removed from the index (`entityType`, `id`, `action`, `error`, `failedAt`)

These events are instance-wide (no `client_id`).

### Provider notices

- `provider.notice`: a pluggable provider (provisioning provider, context import provider) reported something worth knowing, for example a quota that is running low. `code` is always qualified with the provider key (`<providerKey>.<code>`), `severity` is `success`, `info`, `warning` or `danger`. The notice is also shown in the console (toast and notification center); notices are rate limited per provider and workspace
- `provider.notice_resolved`: the provider reported that the condition behind an earlier `warning` or `danger` notice cleared (same `code` and workspace). Sent only when an open notice was resolved; the console marks the notice as resolved

## Payload examples

### `ticket.comment.created`

```json
{
  "id": "comment-uuid",
  "ticketId": "ticket-uuid",
  "authorUserId": "user-uuid",
  "body": "Looks good",
  "createdAt": "2026-07-01T11:00:00.000Z"
}
```

Author email is never included. Ticket body `content` is never included on ticket lifecycle events.

### `deployment_run.created` / `deployment_run.completed`

```json
{
  "id": "run-uuid",
  "clientId": "client-uuid",
  "workflowId": "workflow-uuid",
  "workflowName": "Deploy production",
  "agentId": null,
  "providerRunId": "123456789",
  "status": "completed",
  "conclusion": "success",
  "ref": "main",
  "sha": "4f2a…",
  "url": "https://github.com/acme/app/actions/runs/123456789",
  "triggeredBy": "user",
  "triggeredByUserId": "user-uuid",
  "startedAt": "2026-07-01T11:00:05.000Z",
  "completedAt": "2026-07-01T11:04:40.000Z",
  "createdAt": "2026-07-01T11:00:00.000Z"
}
```

### `agent_task.created` / `agent_task.updated` / `agent_task.deleted`

```json
{
  "id": "task-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "cronExpression": "0 9 * * 1-5",
  "timezone": "Europe/Berlin",
  "enabled": true,
  "approvalStatus": "approved",
  "approvedAt": "2026-07-01T09:00:00.000Z",
  "approvedByUserId": "user-uuid",
  "createdByType": "agent",
  "updatedByType": "user",
  "allowedHandoffAgentIds": ["agent-uuid-2"],
  "allowedContentWrites": ["ticket.create", "ticket.comment"],
  "allowedDeploymentOperations": [],
  "nextRunAt": "2026-07-02T07:00:00.000Z",
  "createdAt": "2026-07-01T08:00:00.000Z",
  "updatedAt": "2026-07-01T09:00:00.000Z"
}
```

### `agent_task_run.created` / `agent_task_run.completed`

```json
{
  "id": "run-uuid",
  "taskId": "task-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "trigger": "schedule",
  "status": "succeeded",
  "failed": false,
  "scheduledFor": "2026-07-02T07:00:00.000Z",
  "startedAt": "2026-07-02T07:00:02.000Z",
  "finishedAt": "2026-07-02T07:04:10.000Z"
}
```

`agent_task_run.created` carries `status` `running` and `finishedAt` `null`.

### `agent_handoff.created` / `agent_handoff.completed` / `agent_handoff.delivery_failed`

```json
{
  "id": "handoff-uuid",
  "clientId": "client-uuid",
  "sourceAgentId": "agent-uuid",
  "targetAgentId": "agent-uuid-2",
  "sourceChatId": null,
  "targetChatId": "chat-session-uuid",
  "sourceTaskId": "task-uuid",
  "sourceTaskRunId": "run-uuid",
  "parentHandoffId": null,
  "depth": 1,
  "status": "completed",
  "deliveryAttempts": 1,
  "delivered": false,
  "deliveryFailed": true,
  "startedAt": "2026-07-02T07:01:00.000Z",
  "finishedAt": "2026-07-02T07:03:00.000Z",
  "deliveredAt": null,
  "createdAt": "2026-07-02T07:00:50.000Z"
}
```

Handoffs from a chat carry `sourceChatId` and no task ids. `status` is `pending` on `agent_handoff.created`.

### `ticket_automation_run.created` / `ticket_automation_run.completed`

```json
{
  "id": "run-uuid",
  "ticketId": "ticket-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "status": "failed",
  "phase": "verify",
  "failureCode": "verify_command_failed",
  "cancellationReason": null,
  "branchName": "automation/4f1c2a9b",
  "baseBranch": "main",
  "iterationCount": 3,
  "verificationPassed": false,
  "startedAt": "2026-07-01T10:00:00.000Z",
  "finishedAt": "2026-07-01T10:20:00.000Z"
}
```

### `agent.created` / `agent.updated` / `agent.deleted` / `agent.started` / `agent.stopped` / `agent.restarted`

```json
{
  "id": "agent-uuid",
  "clientId": "client-uuid",
  "name": "build-agent",
  "description": "Builds the frontend",
  "agentType": "opencode",
  "isolationLevel": "sandboxed",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-01T10:00:00.000Z"
}
```

`agent.deleted` carries `id` and `clientId`. The other fields are `null`. `agent.started`, `agent.stopped` and `agent.restarted` use the same payload.

### `agent.autonomy_updated`

```json
{
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "enabled": true,
  "changed": ["enabled", "maxIterations"],
  "updatedByUserId": "user-uuid"
}
```

`changed` holds the names of the settings that differ from the previous save (`enabled`, `preImproveTicket`, `maxRuntimeMs`, `maxIterations`, `tokenBudgetLimit`); the first save lists all of them.

### `connection.created` / `connection.updated` / `connection.deleted` / `connection.test_failed`

```json
{
  "id": "connection-uuid",
  "kind": "deployment",
  "provider": "github",
  "lastTestStatus": "failed",
  "lastTestedAt": "2026-12-01T10:00:00.000Z"
}
```

`kind` is `deployment` or `atlassian` (then `provider` is `atlassian`). `lastTestStatus` is `untested`, `ok` or `failed`.

### `import_config.created` / `import_config.updated` / `import_config.deleted` / `import_config.run_completed` / `import_config.run_failed`

```json
{
  "id": "import-config-uuid",
  "connectionId": "connection-uuid",
  "provider": "atlassian",
  "importKind": "jira",
  "clientId": "client-uuid",
  "enabled": true,
  "lastRunAt": "2026-12-01T10:00:00.000Z",
  "hasError": false
}
```

`importKind` is `jira` or `confluence`.

### `chat_plan.created` / `chat_plan.updated` / `chat_plan.executed` / `chat_plan.failed` / `chat_plan.canceled`

```json
{
  "id": "plan-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "chatId": "chat-session-uuid",
  "status": "executed",
  "phase": "ready",
  "failureCode": null,
  "createdByUserId": "user-uuid",
  "startedAt": "2026-12-01T10:00:00.000Z",
  "finishedAt": "2026-12-01T10:20:00.000Z"
}
```

`status` is the stored plan status (`pending`, `exploring`, `ready`, `refining`, `executing`, `executed`, `failed`, `cancelled`). The event name uses the convention spelling `canceled`, the status value keeps `cancelled`.

### `graph.build_failed`

```json
{ "clientId": "client-uuid", "scope": "workspace", "failedAt": "2026-12-01T10:00:00.000Z" }
```

### `knowledge_relation.created` / `knowledge_relation.deleted`

```json
{
  "id": "relation-uuid",
  "clientId": "client-uuid",
  "sourceType": "page",
  "sourceId": "page-uuid",
  "targetType": "ticket",
  "targetId": "4f1c..."
}
```

`targetId` is the node id for `page` / `folder` targets and the ticket SHA for `ticket` targets.

### `setting.updated` / `setting.deleted`

```json
{
  "key": "gitToken",
  "category": null,
  "layer": "workspace",
  "clientId": "client-uuid",
  "isSecret": true,
  "updatedByUserId": "user-uuid"
}
```

Instance settings (`layer: "instance"`) carry their `category` and no `clientId`.

### `client.deprovision_failed`

```json
{ "clientId": "client-uuid", "providerType": "hetzner", "serverId": "12345678", "reason": "delete_failed" }
```

### `user.updated` (lock, unlock, authenticator reset)

```json
{ "id": "user-uuid", "role": "user", "changed": ["locked"], "updatedAt": "2026-12-01T10:00:00.000Z" }
```

### `knowledge_node.created` / `knowledge_node.updated` / `knowledge_node.deleted`

```json
{
  "id": "node-uuid",
  "clientId": "client-uuid",
  "nodeType": "page",
  "title": "Deploy runbook",
  "parentId": "folder-uuid",
  "sortOrder": 2,
  "longSha": "4f1c...",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

`nodeType` is `folder` or `page`. Fetch the page through the knowledge API (`knowledge:read`) when you need its content.

### `attachment.created` / `attachment.deleted`

```json
{
  "id": "attachment-uuid",
  "clientId": "client-uuid",
  "ownerType": "ticket",
  "ownerId": "ticket-uuid",
  "fileName": "trace.log",
  "contentType": "text/plain",
  "byteSize": 2048,
  "contentSha256": "9f86d0...",
  "createdByUserId": "user-uuid",
  "createdAt": "2026-07-01T10:00:00.000Z"
}
```

### `chat_message.created`

```json
{
  "agentId": "agent-uuid",
  "direction": "incoming",
  "source": "user",
  "message": "Hello agent",
  "userId": "user-uuid",
  "chatId": "chat-session-uuid"
}
```

`direction` is `incoming` or `outgoing`. `source` is `user` or `agent`. `chatId` is the user-visible chat session when the message is tied to one (may be null for some flows).

### `chat_session.created` / `chat_session.updated` / `chat_session.deleted`

```json
{
  "id": "chat-session-uuid",
  "agentId": "agent-uuid",
  "title": "Investigation",
  "kind": "user",
  "lastMessageAt": "2026-07-01T11:00:00.000Z",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-01T11:00:00.000Z"
}
```

`kind` is `primary`, `user` or `handoff` (the chat an agent handoff runs in). Delete events always include `id` and `agentId`; other fields may be null when only identifiers are available.

### `message_filter.triggered`

```json
{
  "agentId": "agent-uuid",
  "direction": "incoming",
  "status": "dropped",
  "filterType": "regex",
  "filterDisplayName": "Secrets",
  "reason": "Matched secret pattern",
  "wordCount": 3,
  "charCount": 11,
  "userId": "user-uuid",
  "messagePreview": "..."
}
```

`status` is `dropped` or `filtered`; the rule name is in `filterDisplayName`.

### `agent_config.updated`

```json
{
  "layer": "workspace",
  "clientId": "client-uuid",
  "agentId": null,
  "changedRoots": ["egress", "message_filters"],
  "securityRootsChanged": ["egress", "message_filters"],
  "locksChanged": false,
  "secretKeysChanged": [],
  "changedFiles": [],
  "updatedByUserId": "user-uuid"
}
```

Values are never included, only the changed root keys. Global-layer saves carry no `clientId` and are delivered instance-wide. Layer file changes carry the file paths in `changedFiles` (never contents) and no `updatedByUserId`. MCP authorizations of an environment list `mcp:<server>` in `secretKeysChanged`, never the token.

### `agent_config.sync_failed`

```json
{
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "revision": "9f86d0...",
  "target": "config",
  "code": "apply_failed"
}
```

`code` is `apply_failed`, `egress_policy_not_applied` or `sync_error` for `target: "config"` (`revision` is the desired config revision) and `emit_failed` for `target: "files"` (`revision` is the file content hash).

### `egress.blocked` / `egress.observed`

```json
{
  "agentId": "agent-uuid",
  "kind": "web",
  "decision": "blocked",
  "host": "example.org",
  "rule": "not_allowlisted",
  "matchedEntry": null,
  "matchedSource": null,
  "method": "CONNECT",
  "count": 4,
  "firstSeenAt": "2026-07-01T10:00:00.000Z",
  "lastSeenAt": "2026-07-01T10:00:12.000Z",
  "omittedDecisions": 0
}
```

`egress.observed` has the same shape and is emitted in `monitor` mode. See [Egress Filtering](./egress-filtering.md).

### `egress.guard_failed` / `egress.policy_applied` / `egress.policy_failed`

```json
{ "agentId": "agent-uuid", "message": "Egress guard error", "occurredAt": "2026-07-01T10:00:00.000Z" }
```

`egress.guard_failed` uses the payload above. `egress.policy_applied` and `egress.policy_failed` carry `{ "agentId", "mode", "revision", "error" }`.

### `isolation.sandbox_available` / `isolation.sandbox_unavailable` / `isolation.sandbox_kvm_available` / `isolation.sandbox_kvm_unavailable` / `isolation.microvm_available` / `isolation.microvm_unavailable` / `isolation.baseline_failed`

```json
{
  "clientId": "client-uuid",
  "clientName": "Production workspace",
  "level": "sandboxed",
  "runtime": "runsc-systrap",
  "previousState": "ready",
  "state": "probe-failed",
  "reasonCode": "E_SHARED_NETNS_FAILED",
  "recommendedLevel": "standard",
  "revision": "sha256:4f1c...",
  "probedAt": "2026-10-15T09:00:00.000Z"
}
```

`level` is `sandboxed` (`runtime` `runsc-systrap`) for `isolation.sandbox_available` / `_unavailable`, `sandboxed-kvm` (`runtime` `runsc-kvm`) for `isolation.sandbox_kvm_available` / `_unavailable`, `microvm` (`runtime` `runc`, the launcher container) for `isolation.microvm_available` / `_unavailable` and `standard` for `isolation.baseline_failed` (then `recommendedLevel` is `null`). `previousState` is `null` for the first observation of a workspace host. `reasonCode` is `null` when the level is `ready`.

### `agent.isolation_overridden`

```json
{
  "agentId": "agent-uuid",
  "agentName": "build-agent",
  "automaticSelection": "sandboxed",
  "effectiveSelection": "standard",
  "selectedBy": "user-uuid",
  "capabilityRevision": "sha256:4f1c..."
}
```

### `agent.sandbox_creation_failed`

```json
{
  "agentName": "build-agent",
  "isolationLevel": "sandboxed",
  "runtime": "runsc-systrap",
  "error": "The sandboxed (gVisor) container could not be started: ...",
  "occurredAt": "2026-10-15T09:12:00.000Z"
}
```

For a sandboxed-kvm environment `isolationLevel` is `sandboxed-kvm`, `runtime` is `runsc-kvm` and `error` starts with `The sandboxed-kvm (gVisor on KVM) container could not be started: ...`. For a microvm environment `isolationLevel` is `microvm`, `runtime` is `runc` and `error` starts with `The microvm (KVM microVM) container could not be started: ...`. No `agentId` is included because the environment was not created. `error` is truncated to 500 characters.

### `environment_variable.created` / `environment_variable.updated` / `environment_variable.deleted`

```json
{
  "id": "env-var-uuid",
  "agentId": "agent-uuid",
  "variable": "API_KEY",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

Delete events may omit `variable` and timestamps when only identifiers are available.

### `provider.notice`

```json
{
  "providerKey": "hetzner",
  "code": "hetzner.quota_low",
  "severity": "warning",
  "clientId": null,
  "params": { "remaining": 2 },
  "defaultMessage": { "en": "Only 2 servers left in the project quota.", "de": "Nur noch 2 Server im Projektkontingent." }
}
```

`clientId` is `null` when the notice does not belong to a workspace (for example while a new workspace is being provisioned). `params` holds primitive values only; `defaultMessage` is optional.

### `provider.notice_resolved`

```json
{
  "providerKey": "hetzner",
  "code": "hetzner.quota_low",
  "clientId": null,
  "resolveKey": "provider:hetzner.quota_low:instance",
  "resolvedCount": 1
}
```

`resolveKey` is `provider:<code>:<clientId>` (`instance` without a workspace); `resolvedCount` is the number of stored notifications (one per recipient) that were resolved.

## GET endpoints

Endpoints that use `GET` receive the event as query parameters. They cannot subscribe to events that carry user content or personal data (`WEBHOOK_SENSITIVE_EVENT_TYPES`):

- Chat and filters: `chat_message.*`, `chat_session.*`, `chat_plan.*`, `message_filter.triggered`
- Egress: `egress.blocked`, `egress.observed`, `egress.guard_failed`
- Identity: `user.*`, `client_user.*`
- Tickets and knowledge: `ticket.*`, `ticket.comment.created`, `knowledge_node.*`, `attachment.*`
- Agents: `agent.created`, `agent.updated`, `agent.deleted`, `agent.started`, `agent.stopped`, `agent.restarted`, `agent.session_failed`, `agent.chat_failed`, `agent.permission_denied`, `agent.sandbox_creation_failed`, `environment_variable.*`
- Deployments: `deployment_workflow.*`, `deployment_run.*`
- Scheduled tasks (`agent_task.*`, it lists the granted operations) and ticket automation runs (`ticket_automation_run.*`, it carries branch names)
- Settings: `setting.*` (keys can hint at credentials)
- Configuration: `agent_config.updated`, `agent_config.sync_failed`, `agent.autonomy_updated` (acting user, file paths, MCP server names)
- Workspaces and isolation: `client.*` (names, descriptions, endpoints), `isolation.*` and `agent.isolation_overridden` (workspace and agent names), `egress.policy_failed` (raw error text)
- Provider notices: `provider.notice`, `provider.notice_resolved` (codes and texts supplied by providers)

`chat_message.created`, `ticket.comment.created` and `message_filter.triggered` are the documented exceptions to thin payloads: they carry the message or comment text (`message`, `body`, `messagePreview`) and are only delivered via `POST`.

Migration `RemoveSensitiveEventsFromGetWebhooks1795410000000` removed these event types from the subscriptions of existing `GET` endpoints. An endpoint left without any subscribed event was disabled (`disabledReason` explains why); choose other events or switch it to `POST` to enable it again.

## Delivery and retries

Deliveries are queued on the `webhooks` BullMQ queue. Each delivery is retried up to **3 times** with exponential backoff (starting at 5 seconds). Every attempt is logged in the delivery history with its attempt number. The endpoint `consecutive_failures` counter increments only after all retries for an event are exhausted. Endpoints auto-disable after **10** consecutive failed events.

## Delivery log retention

Each webhook endpoint maintains its own delivery log. Retention is enforced **per endpoint** in two phases:

1. **Age-based:** Delete delivery rows older than the configured retention window.
2. **Count-based:** If the endpoint still has more rows than the configured maximum, delete the oldest excess entries (newest entries are kept).

| Setting          | Endpoint field             | Platform default                                |
| ---------------- | -------------------------- | ----------------------------------------------- |
| Retention window | `deliveryLogRetentionDays` | `WEBHOOK_DELIVERY_LOG_RETENTION_DAYS` (30 days) |
| Max entries      | `deliveryLogMaxEntries`    | `WEBHOOK_DELIVERY_LOG_MAX_ENTRIES` (500)        |

Set either field to `null` on update to revert to platform defaults. Omit both on create to use defaults immediately.

Pruning runs after each delivery, when retention settings change, and on the hourly `webhook-delivery-retention.coordinator` background job (`WEBHOOK_DELIVERY_RETENTION_INTERVAL_MS`).

## Endpoint deletion

Deleting a webhook endpoint removes all associated delivery logs immediately (application-level cleanup plus database `ON DELETE CASCADE`). In-flight delivery jobs that finish after deletion skip persisting a delivery log rather than creating orphaned rows.
