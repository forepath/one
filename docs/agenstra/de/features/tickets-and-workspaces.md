<!-- nav: Tickets und Workspaces -->

# Tickets und Workspaces

Projekttickets sind workspace-bezogene Arbeitselemente, die im **Agent-Controller** gespeichert werden. Sie unterstützen Planung, Zusammenarbeit, optionale KI-gestützte Erstellung des Ticketinhalts, die Migration zwischen Workspaces und Ticket-Automatisierung mit nachvollziehbaren Läufen.

## Übersicht

- **Workspace** Im API- und Echtzeitmodell gehört ein Ticket zu einem **Client** (einer entfernten Agent-Manager-Instanz). Die Konsole stellt diesen als Workspace dar, wenn Sie mit den Tickets dieses Clients arbeiten.
- **REST** Tickets auflisten, anlegen, lesen, aktualisieren und löschen; Kommentare hinzufügen; Aktivitäten lesen; einen Ticket-Teilbaum in einen anderen Workspace migrieren; Automatisierung konfigurieren; Automatisierung freigeben oder die Freigabe zurücknehmen; Läufe auflisten, einen Lauf einsehen und einen Lauf abbrechen. Optionale Abläufe umfassen Prototyp-Prompts, Sitzungen zur Inhaltserstellung und das Übernehmen erzeugter Inhalte (Request-Formate siehe OpenAPI).
- **Echtzeit** Nach Änderungen bleibt das Board über Socket.IO im Namespace **`tickets`** konsistent (standardmäßig derselbe TCP-Port wie der Namespace `clients`). Für vollständige Ladevorgänge und Paginierung bleibt REST die maßgebliche Quelle.

## Funktionen

- **Board und Filter** Tickets nach Workspace (`clientId`), Status oder übergeordnetem Ticket auflisten (auch nur Wurzeltickets).
- **Zusammenarbeit** Kommentare und ein Aktivitätsverlauf pro Ticket.
- **Migration** Ein aufgelöstes Wurzelticket mit seinen Nachfahren in einen anderen Workspace verschieben (`targetClientId`); per Echtzeit werden Entfernungen im Quellraum und Upserts im Zielraum gesendet.
- **Automatisierung** Automatisierung pro Ticket konfigurieren, Freigabe erteilen oder widerrufen, Läufe starten und einsehen, laufende Läufe abbrechen. Siehe [Ticket-Automatisierung](./ticket-automation.md). Die Chat-Oberfläche kann zudem vom Controller stammende Automatisierungs-Snapshots im Namespace **`clients`** empfangen (siehe AsyncAPI).
- **Chat-Integration** Auch ohne Beitritt zu `tickets` können Chat-Clients im Namespace **`clients`** `ticketChatTicketUpsert` für Aktualisierungen der Ticket-Metadaten empfangen, die an den Raum `client:{clientId}` gesendet werden.

## Architektur

### REST und Workspace-Zugriff

Tickets werden wie andere Controller-Ressourcen autorisiert: Sie sehen nur Workspaces, auf die Sie zugreifen dürfen (globaler Admin, Ersteller des Clients oder Mitgliedschaft in `client_users`, sofern nicht der API-Key-Modus verwendet wird). Einige Automatisierungs- und Konfigurationsvorgänge erfordern **Workspace-Verwaltungsrechte**; schlägt die Prüfung fehl, wird `403` zurückgegeben (siehe Beschreibungen der OpenAPI-Operationen).

Offene Konsolen können sofort erfahren, wenn sich ein Workspace, seine Mitglieder oder die Isolationsstufen seines
Computers ändern (Live-Bereich `workspaces`). Ein solcher Hinweis nennt nur den Workspace und erreicht nur Personen, die
ihn sehen dürfen: Administratoren und Manager, den Ersteller und die Mitglieder. Zugriffstokens von Administratoren
zählen dabei nur für deren eigene Workspaces.

### Echtzeit: Namespace tickets

```mermaid
sequenceDiagram
    participant UI as TicketsBoard
    participant Http as Controller REST
    participant Svc as TicketsService
    participant RT as TicketBoardRealtime
    UI->>Http: POST-Änderung
    Http->>Svc: Ticket speichern
    Svc->>RT: emitToClient
    RT-->>UI: ticketUpsert an Raum client
```

Nach `setClient` im Namespace **`socket/tickets`** tritt der Socket dem Raum `client:{clientId}` bei. Typische Server-Ereignisse sind:

- `ticketUpsert`. Vollständige Ticketzeile nach dem Anlegen oder Aktualisieren
- `ticketRemoved`. Gelöscht oder aus einem Workspace entfernt (z. B. nach einer Migration)
- `ticketCommentCreated`, `ticketActivityCreated`
- `ticketAutomationUpsert`, `ticketAutomationRunUpsert`, `ticketAutomationRunStepAppended`

## Einstiegspunkte in der Konsole

- Routen **`/tickets`** und **`/tickets/:clientId`** (angemeldet; aktiver Client-Kontext erforderlich). Siehe [Frontend Agent Console](../applications/frontend-agent-console.md).

## Weiterführende Dokumentation

- **[Ticket-Automatisierung](./ticket-automation.md)** Scheduler und Lebenszyklus autonomer Läufe
- **[Atlassian-Import](./atlassian-import.md)** Jira-Issues als Workspace-Tickets und Confluence-Seiten als Wissen (optional `releaseExternalSyncMarker` beim Löschen)
- **[WebSocket-Kommunikation](./websocket-communication.md)** Namespaces `clients` und `tickets`
- **[Backend Agent Controller](../applications/backend-agent-controller.md)** HTTP- und WebSocket-Schnittstelle
- **[Authentifizierung](./authentication.md)** Zugriffsmodi und Rollen

## API- und Protokollreferenzen

- **HTTP**: [Agent Controller OpenAPI](/spec/agent-controller/openapi.yaml), Pfade unter `/tickets`, `/tickets/{id}` sowie Unterpfade für Automatisierung und Migration
- **WebSocket**: [Agent Controller AsyncAPI](/spec/agent-controller/asyncapi.yaml), Kanäle `tickets/*` und zugehörige Ticket-Automatisierungsereignisse unter `clients/*`

---

_Schemas auf Feldebene und Status-Enums finden Sie in der oben verlinkten OpenAPI-Spezifikation._
