<!-- nav: Agent-Runtime -->

# Agent-Runtime (OpenCode)

Der Agent Manager von Agenstra kommuniziert mit Coding-Agenten in Worker-Containern über den **OpenCode-HTTP-Server**
(`opencode serve` auf Port 4096) und nutzt dafür `@opencode-ai/sdk`. Chat-Runden, Tool-Events, Berechtigungen und
Rückfragen laufen über HTTP sowie über einen gemeinsamen Server-Sent-Events-Stream (SSE) pro Container.

## Architektur

```mermaid
flowchart LR
  Console[Agent Console]
  Manager[Agent Manager]
  Runtime[OpenCodeRuntimeService]
  Bridge[OpenCodeEventBridge]
  Worker[Worker-Container]
  OpenCode[opencode serve :4096]
  Mcp[agenstra-MCP-Server]

  Console -->|WebSocket AgentEventEnvelope| Manager
  Manager --> Runtime
  Runtime -->|session.promptAsync| OpenCode
  OpenCode -->|SSE-Events| Bridge
  Bridge --> Runtime
  OpenCode -->|stdio| Mcp
  OpenCode --> Worker
```

Die nach außen sichtbaren APIs (Chat-Events in OpenAPI bzw. AsyncAPI) sind anbieterneutral. Die Provider-Fähigkeiten
melden `transport: 'opencode-http'` unter `GET /api/config` → `agentTypes[].capabilities`, in den Antwort-DTOs der
Agenten und im Client-Profil des Controllers.

## Sitzungen

OpenCode-Sitzungs-IDs werden pro Agent gespeichert (jsonb-Spalte `acp_sessions`, aus Gründen der Migrationskontinuität
beibehalten), indiziert über `resumeSessionSuffix`, und wiederverwendet, solange die Container-ID übereinstimmt:

- **Leeres Suffix** (`''`): die primäre, für Benutzer sichtbare Chat-Sitzung
- **Benutzer-Chats**: `-chat-{uuid}`, wobei `{uuid}` die ID der Chat-Sitzung ist
- **Reserviert/verborgen**: erscheinen nicht in den `chats` des Agenten bzw. in der Oberfläche: `-prompt-enhance`,
  `-ticket-body`, `-ticket-auto-*` (`-ticket-auto-pre`, `-ticket-auto-loop`, `-ticket-auto-commit-msg`) und
  `-plan-{planId}`

## Berechtigungen und Rückfragen

Die OpenCode-Events `permission.*` und `question.*` werden zu `chatEvent`-Frames vom Typ `question`. Die Konsole
beantwortet sie über `POST .../permissions/:id/reply` und `POST .../questions/:id/reply`.

- **Ticket-Automatisierung** (`-ticket-auto-*`, erfordert die Vertrauensmarkierung `unattendedAutomation` des
  Controllers) führt den Agenten `agenstra-automation` mit einem Sitzungs-Regelsatz aus, der alles erlaubt; verbleibende
  Rückfragen werden automatisch freigegeben.
- **Plan Mode im Chat** (`-plan-*`) führt den Agenten `agenstra-plan` aus: Erkundungs-Tools und die Kontext-Tools der
  Plattform sind erlaubt, Schreibzugriffe werden abgelehnt (siehe [Plan Mode im Chat](../features/chat-plan-mode.md)).
- **Kontextzugriffs**-Anfragen des Kontext-MCP-Servers der Plattform nutzen denselben Antwortvertrag für Berechtigungen
  (IDs `ctx_…`, siehe [Agent Context MCP](./context-mcp.md)).

## Prompt-Kontext

Ticket- und Wissenskontext liefert der `agenstra`-MCP-Server im Worker bei Bedarf aus, sofern er verfügbar ist.
Andernfalls wird der Kontext als verborgener Kontext direkt eingefügt. Siehe [Agent Context MCP](./context-mcp.md).

## Benachrichtigungen

Benachrichtigungs-Events für Betreiber (Benachrichtigungsbus des Controllers bzw. Webhooks). Früher hießen sie
`agent.acp.session_failed` bzw. `agent.acp.permission_denied`; bestehende Webhook-Abonnements werden automatisch migriert
(`1792200000000_RenameAgentAcpNotificationEvents`).

| Event                     | Auslöser                                                   |
| ------------------------- | ---------------------------------------------------------- |
| `agent.session_failed`    | Fehler in einer Agentensitzung (`AGENT_SESSION_FAILED`)    |
| `agent.permission_denied` | Berechtigungsanfrage abgelehnt (`AGENT_PERMISSION_DENIED`) |
| `agent.chat_failed`       | Allgemeiner Fehler in einer Chat-Runde (`CHAT_ERROR`)      |

Für gestreamte Token-Deltas gibt es keine Benachrichtigungen.

## Anforderungen an das Worker-Image

Das [Worker-Image](../../../../apps/agenstra/backend-agent-manager/Dockerfile.worker) installiert eine fest gepinnte
OpenCode-1.x-CLI (Build-Argument `OPENCODE_VERSION`) und startet `opencode serve` über seinen Entrypoint, mit
Basic-Authentifizierung über `OPENCODE_SERVER_PASSWORD`. Außerdem enthält es den Kontext-MCP-Server unter
`/opt/agenstra/mcp/agenstra-context-mcp.cjs`.

## Fehlerbehebung

- **Agent wird nie „healthy“**: Prüfen Sie die Ausgabe von `opencode serve` mit `docker logs agenstra-worker-<agentId>`.
- **Authentifizierungsfehler**: Prüfen Sie die Provider-Zugangsdaten in der geschichteten OpenCode-Konfiguration
  (synchronisiert über `auth.set`).
- **Kontext-MCP inaktiv**: Siehe die Fallback-Bedingungen unter [Agent Context MCP](./context-mcp.md#fallback-unverändertes-verhalten).

## Hinweis zur Migration

- Das frühere OpenClaw (Agententyp `openclaw` bzw. AGI-Image) wurde entfernt. Legen Sie betroffene Agenten als `opencode`
  neu an.
- Frühere `cursor`-Agenten wurden auf `opencode` umgestellt.
- Der frühere Transport über das Agent Client Protocol (stdio) wurde entfernt; `ACP_AUTO_APPROVE` wird nicht mehr
  ausgewertet.

## Ausblick: externe Event-Konsumenten

`OutboundAgentEventPublisher` bildet interne Agenten-Events nach außen ab (derzeit eine Senke ohne Funktion). Eine
externe Schnittstelle (z. B. ein ACP- oder anderer Bus-Adapter für IDE-Clients) kann ihn implementieren, ohne den
Chat-Pfad, die ChatFilters oder das Einfügen von Kontext anzufassen.
