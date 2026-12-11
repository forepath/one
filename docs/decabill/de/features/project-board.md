<!-- nav: Projekt-Board -->

# Projekt-Board

Live-Board im Kanban-Stil für Projekt-Tickets mit Socket.IO-Aktualisierungen im Namespace **`projects`**.

## Übersicht

Das Projekt-Board zeigt hierarchische Tickets in Swimlanes nach Status. Admins legen Tickets an, bearbeiten sie, ziehen sie zwischen Lanes und sperren sie. Kunden sehen das Board schreibgeschützt und können Tickets kommentieren. REST-Änderungen senden Echtzeit-Events an alle Clients, die dem Projektraum beigetreten sind.

Spezifikation: [Billing Manager AsyncAPI](/spec/billing-manager/asyncapi.yaml) (Server `projects`).

## Swimlanes

Die Oberfläche zeigt vier aktive Lanes sowie die Endzustände:

| Lane (Board)           | Ticket-Status    | Wer darf verschieben                                   |
| ---------------------- | ---------------- | ------------------------------------------------------ |
| Entwurf                | `draft`          | Nur Admins                                             |
| Offen                  | `todo`           | Nur Admins                                             |
| In Bearbeitung         | `in_progress`    | Nur Admins                                             |
| Prototyp               | `prototype`      | Nur Admins                                             |
| Erledigt / Geschlossen | `done`, `closed` | Nur Admins (im Detail-Editor, nicht per Drag-and-Drop) |

Die Lane-Bezeichnungen sind in der Billing Console lokalisiert. Gesperrte Tickets können Admins weder bearbeiten noch verschieben. Siehe [Sperren](#sperren).

Kunden sehen nie die Steuerelemente zum Anlegen von Tickets oder für Drag-and-Drop (`isAdmin=false` in der Board-Komponente).

## Sperren

Eine Sperre friert den **Lieferumfang** auf dem Board ein, also das, was vereinbart und dokumentiert wurde. Davon getrennt friert die **Abrechnung** **Stunden und Beträge** ein.

### Warum sperren

Typische Gründe für eine Sperre:

- **Abnahme** Das Ticket ist erledigt, und Titel, Beschreibung oder Akzeptanzkriterien sollen sich nicht mehr ändern, nachdem der Kunde sie gesehen hat.
- **Nachvollziehbarkeit** Jedes Ticket hat einen stabilen Inhalts-SHA. Die Sperre markiert diese Version als endgültig und erzeugt einen Aktivitätseintrag `LOCKED`.
- **Schutz vor Versehen** Spätere Änderungen an abgeschlossener Arbeit werden verhindert, während das Projekt aktiv bleibt.

Eine Sperre ist **keine** Voraussetzung für die Zeitabrechnung und erfolgt **nicht** automatisch, wenn Sie Stunden in Rechnung stellen.

### Ticket-Sperre

Admins sperren ein Ticket im Ticket-Detaildialog (Schloss-Symbol) oder über `POST /tickets/{ticketId}` mit `{ "locked": true }`. Die Sperre ist **endgültig**: Weder API noch Oberfläche bieten ein Entsperren.

Wenn `locked` auf true steht:

| Gesperrt                                                                                    | Weiterhin möglich                           |
| ------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Änderungen an Titel, Beschreibung, Status, Priorität, Meilenstein und übergeordnetem Ticket | Lesen (Admin und Kunde)                     |
| Verschieben zwischen Swimlanes                                                              | Vorhandene Kommentare ansehen               |
| Löschen                                                                                     | Vorhandene Zeiteinträge des Tickets ansehen |
| Neue Kommentare                                                                             |                                             |
| Neue Zeiteinträge mit Bezug auf das Ticket                                                  |                                             |

Das Backend lehnt Aktualisierungen und Löschungen mit `400 Cannot update locked ticket` / `Cannot delete locked ticket` ab. Eine erfolgreiche Sperre sendet `ticketUpsert`, `ticketActivityCreated` (`LOCKED`) und `projectSummaryChanged`.

### Meilenstein-Sperre

Admins sperren einen Meilenstein im Meilenstein-Bereich oder über `POST /milestones/{id}/lock`. Die Sperre ist **endgültig**.

Wenn `lockedAt` gesetzt ist:

| Gesperrt                                            | Weiterhin möglich                                                                      |
| --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Umbenennen und andere Feldänderungen am Meilenstein | Meilensteine und Tickets lesen                                                         |
| Löschen des Meilensteins                            | Operationen an Tickets und Zeiteinträgen (sofern das Ticket selbst nicht gesperrt ist) |

Die Meilenstein-Sperre schließt eine **Lieferphase** ab. Die Ticket-Sperre gilt **pro Element** innerhalb einer Phase.

### Zusammenhang mit der Abrechnung

Diese Mechanismen hängen im Arbeitsablauf zusammen, sind im Code derzeit aber **nicht miteinander verbunden**:

| Mechanismus        | Was eingefroren wird                                                              |
| ------------------ | --------------------------------------------------------------------------------- |
| Ticket-Sperre      | Ticket-Umfang und Position auf dem Board                                          |
| Meilenstein-Sperre | Metadaten des Meilensteins                                                        |
| Aufwand abrechnen  | Nicht abgerechnete Zeiteinträge → ausgestellte Rechnung (`billedAt`, `invoiceId`) |

`POST /admin/billing/projects/{projectId}/bill-time` rechnet nicht abgerechnete Zeiteinträge **im angeforderten Zeitraum** ab, unabhängig von Ticket- oder Meilenstein-Sperren. Die Billing Console lädt die Standardwerte für **Von**/**Bis** vor dem Absenden über `GET .../unbilled-time-bounds`. Nach der Zeitabrechnung sind abgerechnete Zeiteinträge unveränderlich. Das ist das **Einfrieren durch die Abrechnung**, nicht die Ticket-Sperre.

Voraussetzungen und Ergebnisse der Rechnungsstellung finden Sie unter [Projekte: Aufwand abrechnen](./projects.md#aufwand-abrechnen).

### Stand der Durchsetzung

- **Ticket-Sperre:** Wird im Backend und in der Oberfläche der Billing Console durchgesetzt.
- **Meilenstein-Sperre für Tickets:** Änderungen an Tickets, deren zugewiesener Meilenstein gesperrt ist, verhindert das Backend **noch nicht** (eine Hilfsfunktion existiert, die Anbindung steht noch aus). Die Meilenstein-Sperre gilt derzeit nur für den Meilenstein-Datensatz selbst.

## REST-Operationen für das Board

Basispfad: `/projects/{projectId}`

### Tickets

| Methode | Pfad                           | Zugriff                                                             |
| ------- | ------------------------------ | ------------------------------------------------------------------- |
| GET     | `/tickets`                     | Lesen für Kunden und Admins (optionale Filter `status`, `parentId`) |
| GET     | `/tickets/{ticketId}`          | Lesen für Kunden und Admins                                         |
| GET     | `/tickets/{ticketId}/comments` | Lesen für Kunden und Admins                                         |
| GET     | `/tickets/{ticketId}/activity` | Lesen für Kunden und Admins                                         |
| POST    | `/tickets`                     | Nur Admins                                                          |
| POST    | `/tickets/{ticketId}`          | Nur Admins                                                          |
| DELETE  | `/tickets/{ticketId}`          | Nur Admins                                                          |
| POST    | `/tickets/{ticketId}/comments` | Kunden oder Admins                                                  |

Tickets unterstützen eine Eltern-Kind-Hierarchie und optional die Zuordnung zu einem Meilenstein. Jedes Ticket erhält zur Nachverfolgbarkeit einen stabilen Inhalts-SHA. Zeiteinträge können auf ein Ticket verweisen (Filter `ticketId` bei `GET /time-entries`). Das Ticket-Detailpanel listet die verknüpften Einträge auf, und Admins können dort Zeit erfassen. Änderungen an Zeiteinträgen eines Tickets senden `timeEntryUpsert` / `timeEntryRemoved` über den WebSocket des Projekt-Boards.

### Meilensteine

| Methode | Pfad                    | Zugriff                                                                                                 |
| ------- | ----------------------- | ------------------------------------------------------------------------------------------------------- |
| GET     | `/milestones`           | Lesen für Kunden und Admins                                                                             |
| POST    | `/milestones`           | Nur Admins                                                                                              |
| POST    | `/milestones/{id}`      | Nur Admins                                                                                              |
| POST    | `/milestones/{id}/lock` | Nur Admins (endgültige Meilenstein-Sperre; siehe [Projekt-Board (Sperren)](./project-board.md#sperren)) |
| DELETE  | `/milestones/{id}`      | Nur Admins                                                                                              |

## WebSocket-Verbindung

### URL und Namespace

Konfigurieren Sie die Laufzeitkonfiguration der Billing Console:

```json
{
  "billing": {
    "tenantId": "default",
    "urls": {
      "websocket": {
        "default": "http://localhost:3200/socket/billing",
        "projects": "http://localhost:3200/socket/projects"
      }
    }
  }
}
```

Fehlt `projects`, leitet der Client die URL über `resolveApiWebsocketUrl` aus der primären WebSocket-URL ab.

Umgebungsvariablen des Backends:

| Variable                       | Standard              | Zweck                                                             |
| ------------------------------ | --------------------- | ----------------------------------------------------------------- |
| `PORT`                         | `3200`                | Port für HTTP und Socket.IO (gemeinsam mit dem Dashboard-Gateway) |
| `PROJECTS_WEBSOCKET_NAMESPACE` | `socket/projects`     | Pfadsegment des Namespace                                         |
| `WEBSOCKET_CORS_ORIGIN`        | → `CORS_ORIGIN` → `*` | CORS-Origin für Browser-Clients (Fallback-Kette)                  |

### Authentifizierung

Übergeben Sie im Socket.IO-Handshake dieselben Zugangsdaten wie bei HTTP:

- **OIDC:** `Bearer <oidc-access-token>` in `auth.Authorization` oder in den Handshake-Headern
- **Benutzer:** `Bearer <jwt>` in `auth.Authorization` oder in den Handshake-Headern
- **API-Schlüssel:** **Nicht unterstützt**. `setProject` sendet `error` mit der Meldung „User not authenticated“

Übergeben Sie den Mandanten im Handshake:

- **Browser-Clients:** `auth.tenantId` und `auth.Authorization`
- **Node-Clients:** `extraHeaders: { 'X-Tenant': 'default', Authorization: '...' }`

Die `tenant_id` des authentifizierten Benutzers muss mit dem Mandanten des Sockets übereinstimmen.

## Events

### Client an Server

| Event        | Payload               | Zweck                                                             |
| ------------ | --------------------- | ----------------------------------------------------------------- |
| `setProject` | `{ projectId: uuid }` | Nach der Zugriffsprüfung dem Raum `project:{projectId}` beitreten |

Bei Erfolg sendet der Server `setProjectSuccess`. Bei einem Fehler sendet er `error` nur an den auslösenden Socket.

### Server an Client

Nach erfolgreichen REST-Änderungen werden Events an den Projektraum (`project:{projectId}`) gesendet:

| Event                   | Zweck                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `ticketUpsert`          | Angelegtes oder aktualisiertes Ticket (vollständiges DTO)                               |
| `ticketRemoved`         | `{ id, projectId }`                                                                     |
| `ticketCommentCreated`  | Neuer Kommentar zu einem Ticket                                                         |
| `ticketActivityCreated` | Eintrag im Aktivitätsprotokoll                                                          |
| `milestoneUpsert`       | Angelegter oder aktualisierter Meilenstein                                              |
| `milestoneRemoved`      | `{ id, projectId }`                                                                     |
| `timeEntryUpsert`       | Angelegter oder aktualisierter Zeiteintrag                                              |
| `timeEntryRemoved`      | `{ id, projectId }`                                                                     |
| `projectSummaryChanged` | Aktualisierte KPI-Zusammenfassung (Tickets, Meilensteine, Zeiteinträge, Zeitabrechnung) |
| `error`                 | Anwendungsfehler für den auslösenden Socket                                             |

## Sicherheitsmodell

- Clients müssen `setProject` aufrufen, bevor sie Raum-Broadcasts erhalten
- Der Server prüft vor dem Beitritt zu einem Raum, ob das Projekt lesbar ist (Admin oder zugewiesener Kunde)
- Die Raummitgliedschaft gilt pro Socket; beim Trennen der Verbindung verlässt der Socket den bisherigen Projektraum
- Mit API-Schlüssel-Authentifizierung ist kein Beitritt zu Projekträumen möglich
- Die Besitzprüfungen bei REST entsprechen dem WebSocket-Zugriff (`ensureProjectReadable`)

Anders als das Dashboard-Status-Gateway **verwendet** das Projekt-Board **Socket.IO-Räume**, die nach Projekt-ID abgegrenzt sind.

## Verbindungsablauf

```mermaid
sequenceDiagram
    participant UI as Billing Console
    participant GW as Projekt-Board-Gateway
    participant DB as PostgreSQL

    UI->>GW: Verbinden (Bearer JWT, tenantId)
    GW->>GW: Authentifizierung und Mandant prüfen
    UI->>GW: setProject { projectId }
    GW->>DB: Projekt + Mandant des Benutzers laden
    GW->>GW: ensureProjectReadable
    GW->>GW: socket.join(project:projectId)
    GW-->>UI: setProjectSuccess
    Note over UI,GW: REST-Änderung an anderer Stelle
    GW-->>UI: ticketUpsert (Raum-Broadcast)
```

## Frontend-Integration

NgRx-Effects in `data-access-billing-console`:

- `connectProjectBoardSocket$`: verbindet beim Öffnen eines Projekt-Boards
- `setProjectBoardSocketProjectEmit$`: sendet nach dem Verbinden `setProject`
- `restoreProjectBoardSocketProject$`: sendet `setProject` nach einem erneuten Verbinden noch einmal
- Socket-Events lösen Aktualisierungen des Board-Slices aus (Tickets, Meilensteine, Zeiteinträge, Zusammenfassung)

Die `ProjectBoardComponent` lädt beim Initialisieren die Tickets per REST, verbindet den Socket und ruft `setProject(projectId)` auf.

## Weiterführende Dokumentation

- **[Projekte](./projects.md)** Zuweisung, Admin-CRUD, Zeitabrechnung, KPIs
- **[Echtzeitstatus](./real-time-status.md)** Separater Namespace `billing` für den Serverstatus
- **[Authentifizierung](./authentication.md)** JWT- und OIDC-Handshake
- **[Mandantenfähigkeit](./multi-tenancy.md)** Mandant im Handshake
- **[Billing Manager AsyncAPI](/spec/billing-manager/asyncapi.yaml)** Vollständige Nachrichtenschemas

---

_Statische API-Schlüssel-Authentifizierung kann keine Aktualisierungen des Projekt-Boards abonnieren; verwenden Sie die interaktive Anmeldung in der Billing Console._
