<!-- nav: API-Referenz -->

# API-Referenz

Vollständige API-Spezifikationen der Backend-Dienste von Agenstra. Alle Spezifikationen liegen im Format OpenAPI 3.1.0 (für HTTP-REST-APIs) bzw. AsyncAPI 3.0.0 (für WebSocket-Gateways) vor.

## Agent-Controller-API

Der Agent Controller ist die zentrale Steuerungsebene für mehrere verteilte Agent-Manager-Instanzen.

### HTTP-REST-API

**OpenAPI-Spezifikation**: [openapi.yaml](/spec/agent-controller/openapi.yaml)

- **Im Swagger Editor ansehen**: [Im Swagger Editor öffnen](https://editor.swagger.io/?url=https://docs.agenstra.com/spec/agent-controller/openapi.yaml)
- **Herunterladen**: [openapi.yaml](/spec/agent-controller/openapi.yaml)

Maßgebliche Quelle im Monorepo: `libs/domains/agenstra/backend/feature-agent-controller/spec/openapi.yaml`. Bereiche und Contributors ergänzen eigene Dateien in `src/spec/`, der Build führt sie zusammen.

Die HTTP-API des Agent Controllers bietet:

- Client-Verwaltung (CRUD-Operationen) und Verwaltung der Client-Benutzer (Modi users / oidc / saml)
- Authentifizierungs-Endpoints für Benutzer (`/auth/*`, `/users/*`) bei `AUTHENTICATION_METHOD=users`
- Tickets, Kommentare, Aktivität, Migration, Automatisierung und unterstützte Erzeugung von Ticket-Inhalten (`/tickets/*`)
- Wissensbaum und Beziehungen (`/knowledge/*`) für Seiten und Ordner des Workspaces
- Nutzungsstatistiken (`/clients/:id/statistics/*`, `/statistics/*`)
- Admin-Übersicht der Instanz für Admins und Manager (`/admin/overview`, Scope `statistics:admin`)
- Gespeicherte In-App-Benachrichtigungen der angemeldeten Person: auflisten, als gelesen markieren, entfernen, leeren (`/in-app-notifications`, Scopes `notifications:read` / `notifications:write`)
- Status des Web-Traffics (Egress) der Agenten, Auswertung der Richtlinien und Event-Statistiken (`/clients/:id/agents/:agentId/egress`, `/clients/:id/statistics/egress-events`)
- Übersicht der Container-Isolation und erneute Prüfung der Workspace-Hosts (`/clients/:id/isolation`, `/clients/:id/isolation/probe`)
- Atlassian-Verbindungen und Importkonfigurationen für Administratoren (`/connections/atlassian/*`, Scope `connections:admin`)
- Konfiguration der Agentenautonomie pro Workspace und pro Agent
- Weitergeleitete Agentenoperationen (CRUD, Modelle, Starten/Stoppen/Neustarten, Umgebungsvariablen)
- Workspace-Deployments: Workflows, Läufe, Jobs und Logs (`/clients/:id/deployments/*`, Scopes `deployments:read` / `deployments:write`) sowie CI/CD-Deployment-Verbindungen für Administratoren (`/connections/deployments/*`, Scope `connections:admin`)
- Weitergeleitete Dateioperationen (Lesen, Schreiben, Anlegen, Löschen, Verschieben)
- Weitergeleitete Operationen der Versionsverwaltung (einschließlich prepare-clean für den Workspace und verify-commands für die Automatisierung)
- Server-Bereitstellung (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest)

#### Schutz vor Überschreiben

Einträge, die Sie bearbeiten können, enthalten eine `version`. Senden Sie diese beim Ändern oder Löschen im Header **`X-Entry-Version`** zurück. Hat inzwischen jemand anderes den Eintrag geändert, wird nichts gespeichert. Die Antwort ist dann **409** mit dem Code `ENTRY_CHANGED` und dem aktuellen Eintrag. Ohne den Header wird nichts verglichen, bestehende Integrationen funktionieren also weiter. Welche Routen den Header unterstützen, steht in der OpenAPI-Spezifikation.

Der Code `ENTRY_BUSY` bedeutet, dass eine andere Änderung am selben Eintrag ungewöhnlich lange dauert. Versuchen Sie es kurz danach erneut.

#### Wissen per REST

| Methode          | Pfad                                  | `operationId`                                                      |
| ---------------- | ------------------------------------- | ------------------------------------------------------------------ |
| GET              | `/knowledge`                          | `listKnowledgeNodes`                                               |
| GET              | `/knowledge/tree`                     | `getKnowledgeTree`                                                 |
| GET              | `/knowledge/by-sha`                   | `getKnowledgeNodeBySha`                                            |
| POST             | `/knowledge`                          | `createKnowledgeNode`                                              |
| GET/PATCH/DELETE | `/knowledge/{id}`                     | `getKnowledgeNode` / `updateKnowledgeNode` / `deleteKnowledgeNode` |
| GET              | `/knowledge/{id}/activity`            | `listKnowledgePageActivity`                                        |
| POST             | `/knowledge/{id}/reorder`             | `reorderKnowledgeNode`                                             |
| POST             | `/knowledge/{id}/duplicate`           | `duplicateKnowledgeNode`                                           |
| GET/POST         | `/knowledge/relations`                | `listKnowledgeRelations` / `createKnowledgeRelation`               |
| DELETE           | `/knowledge/relations/{id}`           | `deleteKnowledgeRelation`                                          |
| GET              | `/knowledge/relations/prompt-context` | `getKnowledgePromptContext`                                        |

#### Vertragspflege (zurückgestellte Lücken)

OpenAPI dokumentiert auch zusammengesetzte Schnittstellen ohne Controller in `feature-agent-controller` (auth/users aus Identity, sofern gebündelt; Admin-Webhooks; OTel-Metriken). Diese Operationen bleiben veröffentlicht. Rein kosmetische Unterschiede bei Parameternamen (Nest `{clientId}` gegenüber OpenAPI `{id}`) sind zurückgestellt.

### WebSocket-Gateway

**AsyncAPI-Spezifikation**: [asyncapi.yaml](/spec/agent-controller/asyncapi.yaml)

- **In AsyncAPI Studio ansehen**: [In AsyncAPI Studio öffnen](https://studio.asyncapi.com/?url=https://docs.agenstra.com/spec/agent-controller/asyncapi.yaml)
- **Herunterladen**: [asyncapi.yaml](/spec/agent-controller/asyncapi.yaml)

Maßgebliche Quelle im Monorepo: `libs/domains/agenstra/backend/feature-agent-controller/spec/asyncapi.yaml`. Bereiche und Contributors ergänzen eigene Dateien in `src/spec/`, der Build führt sie zusammen.

Das WebSocket-Gateway des Agent Controllers bietet:

- **Namespace `clients`** Client-Kontext (`setClient`), `forward` an entfernte Agent-Manager, weitergeleitete Events nach Name, Benachrichtigungen bei erneutem Verbindungsaufbau, vom Controller stammende Ticket-Hinweise für den Chat
- **Namespace `tickets`** Echtzeit für Ticket-Board und Automatisierung (`setClient`, Upserts, Kommentare, Aktivität, Lauf-Events, `knowledgeRelationChanged`)
- **Namespace `pages`** Echtzeit für das Wissens-Board (`setClient`, `knowledgeTreeChanged`, `knowledgeRelationChanged`, `knowledgePageActivityCreated`)
- **Namespace `status`** Benachrichtigungs-Snapshots und -Patches pro Benutzer (`statusSnapshot`, `statusPatch`, `markEnvironmentRead`, `setActiveEnvironment`, `error`)

## Agent-Manager-API

Der Agent Manager verwaltet den Lebenszyklus der Agenten und die Ausführung in Containern.

### HTTP-REST-API

**OpenAPI-Spezifikation**: [openapi.yaml](/spec/agent-manager/openapi.yaml)

- **Im Swagger Editor ansehen**: [Im Swagger Editor öffnen](https://editor.swagger.io/?url=https://docs.agenstra.com/spec/agent-manager/openapi.yaml)
- **Herunterladen**: [openapi.yaml](/spec/agent-manager/openapi.yaml)

Maßgebliche Quelle im Monorepo: `libs/domains/agenstra/backend/feature-agent-manager/spec/openapi.yaml`. Bereiche und Contributors ergänzen eigene Dateien in `src/spec/`, der Build führt sie zusammen.

Die HTTP-API des Agent Managers bietet:

- Agentenverwaltung (CRUD, Modelle, Starten/Stoppen/Neustarten)
- Metadaten der letzten Agentennachricht (`GET /agents/{id}/messages/latest-agent`) zur Erkennung ungelesener Nachrichten
- Status des Egress-Guards und Feed der Entscheidungs-Events (`/agents/{id}/egress`, `/egress/events`)
- Fähigkeiten zur Container-Isolation und Prüfung auf Anforderung (`/isolation`, `/isolation/probe`)
- CRUD für Umgebungsvariablen mit Neustart des Containers
- Konfigurations-Overrides des Workspaces (`/configuration-overrides`)
- Dateisystemoperationen (Lesen, Schreiben, Anlegen, Löschen, Verschieben; optionaler Query-Parameter `context`)
- Operationen der Versionsverwaltung (Git-Status, Branches, Commit, Push, Pull, Rebase, prepare-clean für den Workspace, verify-commands für die Automatisierung)
- Konfigurations-Endpoint (`/config`)

#### Vertragspflege (zurückgestellte Lücken)

`GET /otel/metrics` ist für das gemeinsame Monitoring dokumentiert (außerhalb der Nest-Controller dieses Features). Verschachtelte Felder des Docker-Statistikobjekts sind in AsyncAPI weiterhin nur als Platzhalter unvollständig spezifiziert.

### WebSocket-Gateway

**AsyncAPI-Spezifikation**: [asyncapi.yaml](/spec/agent-manager/asyncapi.yaml)

- **In AsyncAPI Studio ansehen**: [In AsyncAPI Studio öffnen](https://studio.asyncapi.com/?url=https://docs.agenstra.com/spec/agent-manager/asyncapi.yaml)
- **Herunterladen**: [asyncapi.yaml](/spec/agent-manager/asyncapi.yaml)

Maßgebliche Quelle im Monorepo: `libs/domains/agenstra/backend/feature-agent-manager/spec/asyncapi.yaml`. Bereiche und Contributors ergänzen eigene Dateien in `src/spec/`, der Build führt sie zusammen.

Das WebSocket-Gateway des Agent Managers bietet:

- Authentifizierung der Agenten (Event `login`)
- Chat in Echtzeit (`chat`, `chatMessage`, `chatEvent`, `enhanceChat`, `generateTicketBody`, Filterergebnisse)
- Benachrichtigungen über Dateiänderungen (`fileUpdate`, `fileUpdateNotification`)
- Signal für Änderungen am Git-Workspace (`gitStateChanged`)
- Verwaltung von Terminal-Sitzungen (`createTerminal`, `terminalInput`, `terminalOutput`, `terminalResize`, `closeTerminal`) über OpenCode-PTY im Worker
- Verteilung von Container-Statistiken (`containerStats`; standardmäßig alle 15 s auf dem Manager, konfigurierbar über `CONTAINER_STATS_SCHEDULER_INTERVAL`)

## Die Spezifikationen verwenden

### Swagger Editor

Der [Swagger Editor](https://editor.swagger.io/) ist ein Online-Werkzeug zum Ansehen und Bearbeiten von OpenAPI-Spezifikationen. Damit können Sie:

- API-Endpoints interaktiv erkunden
- Client-SDKs generieren
- API-Verträge validieren
- API-Operationen testen

### AsyncAPI Studio

[AsyncAPI Studio](https://studio.asyncapi.com/) ist ein Online-Werkzeug zum Ansehen und Bearbeiten von AsyncAPI-Spezifikationen. Damit können Sie:

- Abläufe von WebSocket-Events visualisieren
- Nachrichtenschemas nachvollziehen
- Dokumentation generieren
- AsyncAPI-Verträge validieren

## Generierte Client-Pakete

Fertige Client-SDKs werden automatisch aus den OpenAPI-Spezifikationen generiert und in GitHub Packages veröffentlicht. Diese Clients bieten typsichere, sprachspezifische Schnittstellen für die Arbeit mit den Agenstra-APIs.

### JavaScript-/TypeScript-Clients

Lokal generieren Sie sie mit:

```bash
nx run agenstra-backend-agent-manager:openapi-client-js
nx run agenstra-backend-agent-controller:openapi-client-js
```

Die Ausgabe landet unter `dist/clients/` (von Git ignoriert) und wird beim Release veröffentlicht als:

**Agent-Manager-Client**: `@forepath/agenstra-agent-manager-client`

**Agent-Controller-Client**: `@forepath/agenstra-agent-controller-client`

Die TypeScript-Clients basieren auf Axios und enthalten vollständige Typdefinitionen und Interfaces. Alle Clients unterstützen konfigurierbare Basis-URLs, sodass Sie die Endpoints flexibel festlegen können.

### Clients installieren

Um die veröffentlichten Clients zu installieren, konfigurieren Sie Ihren Paketmanager für GitHub Packages:

- **npm/yarn**: Konfigurieren Sie in Ihrer `.npmrc` den Scope `@forepath` für die Registry von GitHub Packages

Alle Clients werden mit jedem Release automatisch generiert und veröffentlicht und bleiben so stets synchron mit den aktuellen API-Spezifikationen.

## Weiterführende Dokumentation

- **[Architekturübersicht](../architecture/system-overview.md)** Systemarchitektur und Beziehungen zwischen den Komponenten
- **[WebSocket-Kommunikation](../features/websocket-communication.md)** Muster der Echtzeitkommunikation
- **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)** Details zur Anwendung
- **[Anwendung Backend Agent Manager](../applications/backend-agent-manager.md)** Details zur Anwendung
