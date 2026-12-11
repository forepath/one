<!-- nav: Atlassian-Import -->

# Atlassian-Verbindungen

Der Agent Controller kann **Arbeit aus Atlassian Cloud** in Agenstra **importieren**. Dazu nutzt er gespeicherte **Atlassian-Verbindungen** (Site + Zugangsdaten) und **Importkonfigurationen**, die festlegen, was abgerufen und wo es eingehängt wird. Importe legen **Workspace-Tickets** und **Wissensseiten** auf dem Controller an oder aktualisieren sie; sie laufen nicht in Agent-Containern.

Atlassian-Verbindungen verwalten Sie in der Konsole unter **Verbindungen → Atlassian** (`/connections/atlassian`), neben den CI/CD-Deployment-Verbindungen (`/connections/deployments`).

## Übersicht

- **Atlassian-Verbindungen** Datensätze pro Controller für eine Atlassian-Site: Basis-URL plus Zugangsdaten in einer von zwei [Authentifizierungsvarianten](#authentifizierungsvarianten). Secrets (API-Tokens, OAuth-Client-Secrets) werden mit AES-256-GCM verschlüsselt gespeichert und nur serverseitig verwendet. Listen- und Detail-APIs geben sie nie zurück, und sie werden nicht für die Suche indiziert. Jede Verbindung speichert außerdem das Ergebnis ihres letzten **Verbindungstests** (`lastTestStatus` `untested` / `ok` / `failed`, `lastTestMessage`, `lastTestedAt`); die Konsole zeigt es als Status-Badge an.
- **Importkonfigurationen** Jede Konfiguration verknüpft eine Verbindung mit einem **Workspace** (`clientId`), einer Import-**Art** (`jira` oder `confluence`), einem optionalen Abfragebereich (JQL, Board-ID, CQL, Space-Key usw.) und optionalen **übergeordneten** Zielen in Agenstra (übergeordnetes Ticket für Jira-Swimlanes, übergeordneter Ordner für Confluence-Seiten). Konfigurationen lassen sich aktivieren oder deaktivieren; jeder Lauf hält ggf. `lastRunAt` und `lastError` fest.
- **Provider-Modell** Derzeit ist **Atlassian** (`atlassian`) als Provider registriert. Der Controller verwendet eine kleine Factory, sodass sich später weitere Provider ergänzen lassen, ohne die HTTP-Schnittstelle zu ändern. Zusätzliche Import-Backends registrieren Sie mit `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` (siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md)).
- **Ausführung** Ein regelmäßig laufender **Scheduler** lädt aktivierte Konfigurationen in Batches und ruft den Provider pro Tick mit einem **Elementbudget** auf. Administratoren können eine einzelne Konfiguration auch bei Bedarf in der Konsole **ausführen** oder den Run-Endpunkt per `POST` aufrufen.

## Authentifizierungsvarianten

| `authType`       | Zugangsdaten                                                   | So ruft der Controller Atlassian auf                                                                                                                                                                                                                                           |
| ---------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app` (Standard) | OAuth-2.0-**Client-ID** + **Client-Secret** eines Dienstkontos | `POST https://auth.atlassian.com/oauth/token` (`grant_type=client_credentials`), Cloud-ID aus `GET {site}/_edge/tenant_info`, REST über `https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/...` und `https://api.atlassian.com/ex/confluence/{cloudId}/wiki/rest/api/...` |
| `token`          | **E-Mail-Adresse** des Kontos + **API-Token**                  | HTTP Basic gegen die Site-URL (`{site}/rest/api/3/...`, `{site}/wiki/rest/api/...`)                                                                                                                                                                                            |

- **`app`** ist die empfohlene Variante: Der Import läuft als eigenes **Atlassian-Dienstkonto**, das nur sieht, was Sie ihm freigeben, und seine Zugangsdaten hängen an keiner Person. Access-Tokens werden bis eine Minute vor ihrem Ablauf im Speicher gecacht (pro Verbindung; eine Änderung der Verbindung verwirft den Cache). Die ermittelte Cloud-ID wird an der Verbindung gespeichert (`cloudId`) und bei einer Änderung der Site-URL neu ermittelt. `app` setzt eine Atlassian-**Cloud**-Site voraus.
- **`token`** verwendet ein persönliches API-Token (oder das eines Dienstkontos) mit HTTP-Basic-Authentifizierung. Diese Variante funktioniert auch mit Basis-URLs von Jira / Confluence Server und Data Center. Verbindungen, die vor Einführung der Authentifizierungsvarianten angelegt wurden, sind `token`-Verbindungen.
- **Wechseln** Sie die Authentifizierungsart einer bestehenden Verbindung, benötigen Sie die Zugangsdaten der neuen Art. Bearbeiten Sie die Verbindung ohne Wechsel, bleibt ein leer gelassenes Secret unverändert gespeichert. Eine Änderung der Site-URL oder der Zugangsdaten setzt den Teststatus auf `untested` zurück.
- **Testen** (`POST /api/connections/atlassian/connections/{id}/test`) beschafft die Zugangsdaten wie oben beschrieben und ruft Jira `/rest/api/3/myself` auf. Lehnt Jira den Aufruf ab (z. B. bei einem Dienstkonto nur für Confluence), versucht der Test Confluence `/rest/api/space`. Das Ergebnis wird an der Verbindung gespeichert. Fehlermeldungen enthalten nur HTTP-Statuscodes und OAuth-Fehlercodes, nie Zugangsdaten oder Antwortinhalte der Gegenstelle.

### OAuth-Zugangsdaten für ein Atlassian-Dienstkonto einrichten (`app`)

1. Öffnen Sie in der **Atlassian Administration** (`admin.atlassian.com`) Ihrer Organisation **Directory → Service accounts** und **legen Sie ein Dienstkonto an** (z. B. `agenstra-import`).
2. Geben Sie dem Dienstkonto **Produktzugriff** auf Jira und/oder Confluence der Site, aus der Sie importieren möchten, und gewähren Sie ihm Zugriff auf die Projekte und Spaces, die es lesen soll (Projektrollen / Space-Berechtigungen, wie bei jedem anderen Benutzer).
3. **Legen Sie** am Dienstkonto **Zugangsdaten** vom Typ **OAuth 2.0** (Client Credentials) **an**. Wählen Sie die **Scopes**, die der Import benötigt, mindestens:
   - Jira: `read:jira-work` und `read:jira-user` (Issue-Suche, Board-Issues, Verbindungstest), zusätzlich `read:board-scope:jira-software` / `read:issue-details:jira`, wenn Sie über Board-IDs importieren.
   - Confluence: `read:confluence-content.all` und `read:confluence-space.summary` (CQL-Suche, Seiteninhalte, Verbindungstest) oder die entsprechenden granularen Scopes (`read:content:confluence`, `read:page:confluence`, `read:space:confluence`, `search:confluence`).
4. Kopieren Sie **Client-ID** und **Client-Secret** (das Secret wird nur einmal angezeigt).
5. Öffnen Sie in der Konsole **Verbindungen → Atlassian**, wählen Sie **Verbindung anlegen**, lassen Sie **OAuth (Dienstkonto)** ausgewählt, geben Sie die Site-URL (`https://your-site.atlassian.net`), Client-ID und Client-Secret ein, speichern Sie und führen Sie **Testen** aus.

Ablauf und Rotation der Zugangsdaten verwalten Sie in der Atlassian Administration. Bearbeiten Sie nach einer Rotation die Verbindung und geben Sie das neue Client-Secret ein.

### API-Token verwenden (`token`)

1. Melden Sie sich mit dem Konto an, das der Import verwenden soll, und erstellen Sie unter `https://id.atlassian.com/manage-profile/security/api-tokens` ein API-Token.
2. Legen Sie in der Konsole eine Verbindung an, wählen Sie **API-Token** und geben Sie Site-URL, E-Mail-Adresse des Kontos und Token ein.

## Warum direkt im Controller?

Tickets und Wissensbäume liegen bereits auf dem Controller ([Tickets und Workspaces](./tickets-and-workspaces.md)). Der Import nutzt diese Services, sodass importierte Issues und Seiten dieselben APIs, Berechtigungen und (bei Tickets) dasselbe Echtzeitverhalten des Boards nutzen wie manuell angelegte Inhalte.

## Zugriffskontrolle

- **HTTP** Alle Routen unter `/api/connections/atlassian` erfordern dieselbe **Admin-Prüfung** wie die globale [Agent-Konfiguration](./agent-configuration.md): Der Benutzer muss **globaler Administrator** (`UserRole.ADMIN`) sein, es sei denn, die Anfrage ist per **API-Schlüssel** authentifiziert (`isApiKeyAuth`). Dann entfällt die Rollenprüfung für vertrauenswürdige Automatisierung. Persönliche Zugriffstoken benötigen zusätzlich den Scope **`connections:admin`** ([Authentifizierung](./authentication.md)).
- **Konsole** Die Route **`/connections/atlassian`** verwendet `authGuard` und `adminGuard` (dieselbe Bedingung wie `/filters` und die Benutzerverwaltung). Der Eintrag **Verbindungen** in der Seitenleiste erscheint nur, wenn diese Admin-Bedingung erfüllt ist.

Interaktive Benutzer ohne Admin-Rolle erhalten von der API **403** und können die Admin-Oberfläche für Importeinstellungen nicht öffnen.

## Jira und Confluence im Vergleich

- **Jira** Importiert Issues, die zum konfigurierten Bereich passen (z. B. JQL und optionale Board-Hinweise), in das Ticket-Modell, einschließlich Umwandlung der Beschreibung, soweit unterstützt (ADF und Wiki-Markup werden für die Speicherung in Richtung Markdown normalisiert).
- **Confluence** Importiert Seiten, die zu CQL- bzw. Strukturregeln passen, in den Wissensbaum, sofern konfiguriert unter dem gewählten übergeordneten Ordner. Confluence-**Storage-HTML** und Wiki-Markup werden für die Inhalte importierter Seiten in Richtung Markdown umgewandelt.

Die genauen Feldmatrizen und Validierungsregeln sind in den OpenAPI-DTOs definiert (`CreateExternalImportConfigDto`, `UpdateExternalImportConfigDto` usw.).

## Queue-Jobs und manuelle Läufe

Der **Kontextimport** verwendet BullMQ: Ein wiederkehrender Koordinator reiht pro aktivierter Konfiguration einen Unit-Job ein (siehe [Hintergrund-Jobs](../deployment/background-jobs.md)). Relevante Umgebungsvariablen (mit Standardwerten, wo zutreffend):

| Variable                                | Aufgabe                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `CONTEXT_IMPORT_SCHEDULER_INTERVAL_MS`  | Wiederholintervall des Koordinators in Millisekunden (Standard `120000`). Mit `0` oder kleiner **deaktivieren** Sie den Koordinator. |
| `CONTEXT_IMPORT_SCHEDULER_CONFIG_BATCH` | Höchstzahl aktivierter Konfigurationen, die pro Koordinator-Tick eingereiht werden (Standard `3`).                                   |
| `CONTEXT_IMPORT_ITEM_BUDGET`            | Weiche Obergrenze für verarbeitete Elemente pro Konfiguration und Unit-Job (Standard `25`).                                          |

Administratoren können **`POST /api/connections/atlassian/configs/{id}/run`** (HTTP 202) auslösen, um eine Konfiguration sofort auszuführen, ohne auf den nächsten Koordinator-Tick zu warten.

Um die Importausführung vollständig abzuschalten (z. B. in einer Staging-Umgebung), setzen Sie **`ATLASSIAN_IMPORT_DISABLED=true`**. Der Provider liefert dann für Importläufe ein wirkungsloses Ergebnis, während sich Verbindungen und Konfigurationen weiterhin über die API verwalten lassen.

## Sync-Markierungen und Bereinigung

Importe verwenden **Sync-Markierungen** in der Controller-Datenbank, um doppelte Anlagen zu vermeiden und Atlassian-Entitäten den Tickets und Wissensknoten in Agenstra zuzuordnen. Löschen Sie ein importiertes Ticket oder eine importierte Seite, können Sie die Markierung optional **freigeben**, damit ein späterer Import das Element neu anlegen kann. Konsole und REST-Schicht bieten dafür beim Löschen ein Query-Flag an (siehe OpenAPI zu den `DELETE`-Operationen für Tickets und den Wissensbaum sowie den Query-Parameter `releaseExternalSyncMarker`).

Administratoren können über **`DELETE /api/connections/atlassian/configs/{id}/markers`** **alle Markierungen** einer Konfiguration **löschen**, wenn ein vollständiger Neuimport gewünscht ist (die Idempotenz ist dann bis zu den nächsten erfolgreichen Läufen aufgehoben).

## Einstiegspunkte in der Konsole

- Route **`/connections/atlassian`** (**Verbindungen → Atlassian**), nur für Administratoren: Verbindungen mit Authentifizierungsvariante und Verbindungsstatus, Importkonfigurationen, Verbindung testen, ausführen, Markierungen löschen, Dialoge zum Anlegen, Bearbeiten und Löschen (siehe [Frontend Agent Console](../applications/frontend-agent-console.md)).

Boards enthalten keine vollständige Importverwaltung; Betreiber verwalten Importe über diese Route.

## Weiterführende Dokumentation

- **[Tickets und Workspaces](./tickets-and-workspaces.md)** Zielmodell für Jira-Importe
- **[Agent-Konfiguration](./agent-configuration.md)** Dasselbe Autorisierungsmuster aus Admin-Rolle / API-Schlüssel auf dem Controller
- **[Authentifizierung](./authentication.md)** Rollen und Authentifizierungsmodi
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md)** `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` und Verhalten des gemeinsamen Loaders
- **[Backend Agent Controller](../applications/backend-agent-controller.md)** Nest-Anwendung und Präfix `/api`
- **[Frontend Agent Console](../applications/frontend-agent-console.md)** Routen und Anbindung der NgRx-Features
- **[API-Referenz](../api-reference/README.md)** Wo die gebündelte OpenAPI-Spezifikation liegt
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)** Vollständige Referenz der Umgebungsvariablen für Controller und Frontend (einschließlich der Variablen des Import-Schedulers)

## API-Referenzen

- [Agent Controller OpenAPI](/spec/agent-controller/openapi.yaml) Pfade `/connections/atlassian/connections`, `/connections/atlassian/configs`, Run, Markierungen und Verbindungstest

---

_Standardwerte für die Paginierung (`limit` / `offset`), Antwortformate und Fehlercodes entnehmen Sie der oben verlinkten OpenAPI-Spezifikation._
