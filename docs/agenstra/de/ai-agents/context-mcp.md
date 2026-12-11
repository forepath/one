<!-- nav: Kontext-MCP -->

# Agent Context MCP

Chat-Prompts enthalten nicht mehr den vollständigen Text referenzierter Tickets, Wissensseiten und verknüpfter Chat-Pläne. Der Agent Manager fügt
einen kurzen Hinweis hinzu (Titel, Größen, Referenzen und ein **Kontext-Ticket**), und der Agent liest das Benötigte über
den von der Plattform verwalteten MCP-Server `agenstra`, der im Worker-Image enthalten ist. Der Server spricht MCP
2026-07-28 sowie die Revisionen aus dem Jahr 2025, die OpenCode verwendet (`@modelcontextprotocol/server` v2,
`serveStdio`).

## Ablauf

```mermaid
sequenceDiagram
    participant U as Konsole / Automatisierung
    participant C as Agent Controller
    participant M as Agent Manager
    participant O as OpenCode (Worker)
    participant X as agenstra-MCP (Worker)

    U->>C: Chat + contextInjection (Ticket-, Wissens- und Plan-Referenzen)
    C->>C: automatische Anreicherung, freigegebene Inhalte auflösen
    C->>M: Chat (Inhalte + Referenzen über den bestehenden Socket)
    M->>M: Kontext-Ticket ausstellen (an Agent und Chat gebunden), Elemente speichern
    M->>O: Prompt nur mit Hinweisen
    O->>X: agenstra_context_get(ticket, item:1)
    X->>M: GET /api/agent-context/tickets/:ticket/items/item:1 (Agent-Token)
    M-->>X: Inhalt
    O->>X: agenstra_context_search / request_access
    X->>M: Suche / Zugriffsanfrage
    M->>C: agentContextRequest (Socket.IO-Ack) — Metadaten / Inhalt
    M-->>U: Rückfrage (Subtyp context_access), wenn der Benutzer entscheiden muss
```

## Tools

| Tool                              | Zweck                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `agenstra_context_list`           | Für diesen Prompt freigegebene Elemente, Anhänge, Workspace-Mount und ausgewählte Umgebungen         |
| `agenstra_context_mounts`         | Umgebungen des Workspaces und ihre schreibgeschützten Mounts unterhalb von `/opt/workspace`          |
| `agenstra_context_search`         | Metadaten von Tickets und Wissen des Workspaces sowie der eigenen Pläne des Agenten                  |
| `agenstra_context_get`            | Vollständiger Inhalt von `item:<n>` oder eines freigegebenen `ticket:` / `knowledge:` / `plan:<sha>` |
| `agenstra_context_request_access` | Zugriff auf noch nicht freigegebene Referenzen anfragen (liefert `granted`, `denied`, `pending`)     |

Metadaten sind immer durchsuchbar; für den Inhalt von Elementen, die nicht Teil des Prompts waren, ist eine
Zugriffsanfrage nötig. `agenstra_context_get` liefert außerdem den vollständigen `sha` des Elements und seine `revision`
(Version), die Inhaltsänderungen zurückgeben.

Derselbe Server stellt die Tools `agenstra_tasks_*` bereit, mit denen der Agent seine eigenen wiederkehrenden Aufgaben
verwaltet (`/api/agent-context/tasks`, gleiches Agent-Token, als `agentTaskRequest` an den Controller weitergeleitet).
Siehe [Agentenaufgaben](../features/agent-tasks.md).

Die Tools `agenstra_handoff_*` übergeben Aufgaben an andere Agenten desselben Workspaces
(`/api/agent-context/handoffs`, weitergeleitet als `agentHandoffRequest`). Siehe
[Agentenübergaben](../features/agent-handoffs.md).

Die Tools `agenstra_graph_*` lesen Umgebungsgraphen: die Struktur (Module, Dateien, Symbole, Importe, Dokumentation,
Anweisungsdateien), den Pfadbaum und den Verlauf der Prompt-Referenzen der eigenen Umgebung und jeder unterhalb von
`/opt/workspace` eingehängten Umgebung (`/api/agent-context/graphs`, gleiches Agent-Token, vom Manager selbst
beantwortet). Siehe [Umgebungsgraphen](../features/environment-graphs.md).

`agenstra_client_tools_call` / `agenstra_client_tools_result` rufen die Function-Tools auf, die ein API-Client mit dem
aktuellen Request übergeben hat ([OpenAI-kompatible API](../features/openai-compatible-api.md#function-calling-client-tools)):
nur für das Ticket der jeweiligen Runde, nur bei einem passenden Tool-Aufruf des Agenten und nur über die
Verbindung, die die Runde gestartet hat (`/api/agent-context/client-tools/:ticket/calls`, weitergeleitet als
`agentClientToolRequest`).

Die Tools `agenstra_deployments_*` verfolgen, starten und schlagen CI/CD-Deployment-Workflows (GitHub Actions, GitLab CI,
Jenkins) vor, die der Umgebung des Agenten zur Verfügung stehen (`/api/agent-context/deployments`, gleiches
Agent-Token, weitergeleitet als `agentDeploymentRequest`). Siehe [Deployments](#deployments).

### Deployments

Workspace-Admins definieren Deployment-Workflows auf Basis instanzweiter CI/CD-Verbindungen (Konsolenseite _Pipelines_,
Verbindungen unter _Verbindungen_). Ein Workflow steht entweder allen Umgebungen des Workspaces zur Verfügung (`global`)
oder ist ausgewählten Umgebungen zugewiesen. `agentTriggerEnabled` legt fest, ob diese Umgebungen Läufe starten und
abbrechen dürfen oder sie nur lesen. Umgebungen können außerdem Workflows für sich selbst vorschlagen (siehe
[Workflows, die eine Umgebung selbst verwaltet](#workflows-die-eine-umgebung-selbst-verwaltet)).

| Tool                                    | Zweck                                                                                                                              |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `agenstra_deployments_list_workflows`   | Aktivierte, freigegebene Workflows, die der Umgebung zur Verfügung stehen, sowie ihre eigenen Vorschläge (mit `approvalStatus`)    |
| `agenstra_deployments_get_workflow`     | Einer dieser Workflows (Refs, definierte Inputs, `agentTriggerEnabled`, `approvalStatus`)                                          |
| `agenstra_deployments_sync`             | Die neuesten Läufe eines nutzbaren Workflows beim Provider in den Verlauf importieren (höchstens alle 30 s pro Workflow)           |
| `agenstra_deployments_list_runs`        | Aktuelle Läufe dieser Workflows, neueste zuerst (`workflowId`, `limit` ≤ 100)                                                      |
| `agenstra_deployments_get_run`          | Ein Lauf mit seinen Jobs (aktive Läufe werden beim Provider aktualisiert)                                                          |
| `agenstra_deployments_get_run_logs`     | Log-Ende eines Laufs oder eines Jobs (höchstens 200 000 Byte, `truncated` bei Kürzung)                                             |
| `agenstra_deployments_trigger`          | Einen Lauf starten (`ticket`, `workflowId`; `ref` muss die Standard-Ref sein; `inputs` nur mit definierten Namen)                  |
| `agenstra_deployments_cancel_run`       | Einen aktiven Lauf abbrechen (`ticket`, `runId`)                                                                                   |
| `agenstra_deployments_action_status`    | Weiter auf einen Start bzw. Abbruch im Status `pending` warten (`ticket`, `requestId`)                                             |
| `agenstra_deployments_list_connections` | Verbindungen, auf denen der Workspace Workflows anlegen darf (ID, Bezeichnung, Provider, Status; kein Durchsuchen von Repositorys) |
| `agenstra_deployments_create_workflow`  | Einen Workflow für die eigene Umgebung vorschlagen (ausstehend, bis ein Workspace-Admin ihn freigibt)                              |
| `agenstra_deployments_update_workflow`  | Einen eigenen Workflow ändern (nur dieser Umgebung zugewiesen); Inhaltsänderungen erfordern eine erneute Freigabe                  |
| `agenstra_deployments_delete_workflow`  | Einen eigenen Workflow (nur dieser Umgebung zugewiesen) samt Laufverlauf löschen                                                   |

Routen (Manager, Agent-Token) unterhalb von `/api/agent-context`: `GET deployments/workflows`, `POST deployments/workflows`,
`GET deployments/workflows/:workflowId`, `POST deployments/workflows/:workflowId/sync`,
`PATCH deployments/workflows/:workflowId`, `DELETE deployments/workflows/:workflowId`, `GET deployments/connections`,
`POST deployments/workflows/:workflowId/trigger` (Body `{ ticket, ref?, inputs? }`), `GET deployments/runs`,
`GET deployments/runs/:runId`, `GET deployments/runs/:runId/logs?jobId`, `POST deployments/runs/:runId/cancel`
(Body `{ ticket }`), `GET deployments/actions/:requestId?ticket=`.

#### Läufe starten und abbrechen

`agenstra_deployments_trigger` und `agenstra_deployments_cancel_run` erhalten das Kontext-Ticket des Prompts (wie die
Inhalts-Tools) und werden pro Sitzung entschieden, wie bei [Inhaltsänderungen](#inhaltsänderungen). Das Ergebnis ist eine
Entscheidung: `applied` (mit dem Lauf), `pending` (rufen Sie `agenstra_deployments_action_status` mit der `requestId`
auf), `denied` oder `failed` (mit einer Meldung).

| Sitzung                                                            | Starten / Abbrechen                                                                                                        |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Sichtbarer Chat                                                    | Fragt Sie bei jeder Aktion (Subtyp `context_deployment`): _Allow once_, _Allow for this chat_, _Deny_                      |
| Läufe wiederkehrender Aufgaben (`-task-*`, unbeaufsichtigt)        | Nur die Operationen, die ein Benutzer für die Aufgabe freigegeben hat (`allowedDeploymentOperations`, Standard: keine)     |
| Ticket-Automatisierung (`-ticket-auto-*`, unbeaufsichtigt)         | Nur die Operationen, die für die Automatisierung des Tickets erlaubt sind (`allowedDeploymentOperations`, Standard: keine) |
| Erkunden / Verfeinern im Plan Mode im Chat (`-plan-*`, nur lesend) | Nie (der Regelsatz für Pläne erlaubt `agenstra_deployments_*` nicht)                                                       |
| Prompt-Verbesserung, Erzeugung von Ticket-Inhalten (verborgen)     | Nie                                                                                                                        |

- **Die Rückfrage zeigt, was ausgeführt wird.** Bei einem Start nennt sie den Workflow, das Repository (und die
  GitHub-Workflow-Datei), die Verbindung, die Ref, die bereitgestellt wird (die Standard-Ref des Workflows), und die
  Inputs, die der Agent überschreibt; bei einem Abbruch nennt sie den Lauf, seinen Status und den Workflow.
  _Allow for this chat_ gilt nur in diesem Chat und nur für weitere Aktionen der **gleichen Operation auf demselben
  Workflow**. Rückfragen werden über den Endpoint für Berechtigungsantworten beantwortet (IDs beginnen mit `ctx_dep_`);
  unbeantwortete Rückfragen verfallen nach 30 Minuten. Aktionen, die der Controller ohnehin ablehnen würde (ausstehender
  oder deaktivierter Workflow, kein `agentTriggerEnabled`, andere Ref, unbekannte Inputs, abgeschlossener Lauf), werden
  sofort ohne Rückfrage beantwortet.
- **Unbeaufsichtigte Läufe tun nur, was für sie erlaubt wurde.** Der Manager leitet die Quelle der Sitzung weiter
  (`task` mit ihrer ID oder `automation`), niemals Eingaben des Agenten, und nur solange diese verborgene Sitzung die
  einzige ist, die der Agent ausführt. Der Controller liest die Aufgabe (freigegeben, Operation in
  `allowedDeploymentOperations`) bzw. die Ticket-Automatisierung (Operation erlaubt) erneut, bevor er etwas startet oder
  abbricht. `agentTriggerEnabled` allein erlaubt unbeaufsichtigten Läufen nicht mehr, jeden Workflow zu starten.
- Höchstens 10 Start- bzw. Abbruchaktionen pro Kontext-Ticket (Runde).

#### Regeln für Workflows

- **Der Controller entscheidet.** Der Manager prüft nur Form und Grenzen und leitet die authentifizierte Agent-ID
  weiter. Der Controller antwortet innerhalb des Workspaces, an den die Verbindung gebunden ist, und stellt nur
  aktivierte, freigegebene Workflows bereit, die global sind oder dem Agenten zugewiesen sind (dazu die eigenen
  Vorschläge des Agenten), außerdem die Läufe dieser Workflows sowie `trigger` / `cancelRun` nur mit
  `agentTriggerEnabled`. Unbekannte IDs und Workflows anderer Umgebungen werden als nicht gefunden gemeldet; eine
  Verbindung, die dem Workspace nicht mehr zur Verfügung steht, antwortet mit 403.
- **Festgelegte Starts.** Starts durch Umgebungen verwenden immer die Standard-Ref des Workflows und dürfen nur die in
  `defaultInputs` aufgeführten Inputs überschreiben; jede andere Ref und jeder andere Input-Name wird abgelehnt.
- **Keine doppelten Läufe.** Lesezugriffe probieren jede Controller-Verbindung des Agenten aus; ändernde Aktionen
  (Starten, Abbrechen, Anlegen / Ändern / Löschen von Workflows, Synchronisieren des Verlaufs) gehen an genau eine
  Verbindung (60 s Timeout für die Bestätigung, der Controller ruft den Provider auf). So kann eine langsame Antwort
  niemals zu einer doppelten Ausführung führen.
- **Als Agent protokolliert.** Von einer Umgebung gestartete Läufe tragen `triggeredBy: agent` und ihre `agentId` und
  erscheinen live auf der Konsolenseite _Pipelines_ sowie im Audit-Log des Workspaces.
- Zugangsdaten der Provider gelangen nie in den Worker; die Tools sehen nur Metadaten und Logs der Läufe.

#### Workflows, die eine Umgebung selbst verwaltet

Wie bei wiederkehrenden Aufgaben kann eine Umgebung mit `agenstra_deployments_create_workflow` Deployment-Workflows für
sich selbst vorschlagen (Verbindung aus `agenstra_deployments_list_connections`, Repository, GitHub-Workflow-Datei,
Standard-Ref bzw. -Inputs, optional `agentTriggerEnabled`). Diese Tools benötigen kein Kontext-Ticket; geschützt sind sie
durch die Freigabe:

- Der Workflow ist immer nur der vorschlagenden Umgebung zugewiesen (`scope: environments`, keine anderen Umgebungen;
  Geltungsbereich und Zuweisung sind nicht Teil der Eingabe) und bleibt **ausstehend**, bis ein Workspace-Admin ihn auf
  der Konsolenseite _Pipelines_ freigibt. Niemand kann Läufe eines ausstehenden Workflows starten, und andere
  Umgebungen sehen ihn nicht.
- Die Umgebung kann nur Workflows ändern oder löschen, die ausschließlich ihr zugewiesen sind; alles andere wird als nicht
  gefunden beantwortet. Ändert sie freigegebene Inhalte (Verbindung, Repository, Workflow, Standard-Ref bzw. -Inputs, Name,
  Beschreibung, `agentTriggerEnabled`) oder aktiviert sie den Workflow wieder, ist er erneut ausstehend; das
  Deaktivieren behält die Freigabe bei.
- Fordern Sie `agentTriggerEnabled` nur an, wenn die Umgebung den Workflow selbst ausführen muss; Läufe folgen weiterhin
  den oben beschriebenen Sitzungsregeln.
- Plan-Sitzungen erhalten diese Tools nie (der Regelsatz für Pläne verweigert jedes Tool `agenstra_deployments_*`).

### Workspace-Mounts

Jeder Worker hängt die Agentenverzeichnisse des Hosts schreibgeschützt unter `/opt/workspace` ein (siehe
[Sicherheit der Container-Images](../security/container-images.md)): Das Arbeitsverzeichnis jeder Umgebung erscheint als
`/opt/workspace/<mount id>`, wobei die Mount-ID der Name des Host-Verzeichnisses ist (`/opt/agents/<mount id>`),
**nicht** die ID der Umgebung. Kontexthinweise nennen immer diesen Mount und das Tool, das ihn zuordnet.

`agenstra_context_mounts` (Route `GET /api/agent-context/tickets/:ticket/mounts`) listet zuerst die aufrufende Umgebung
(mit ihrem beschreibbaren Arbeitsverzeichnis, z. B. `/app`) und danach die anderen Umgebungen des Workspaces mit
Umgebungs-ID, Name, Beschreibung, Repository, Mount-ID und Mount-Pfad; Umgebungen, die für den Request als Kontext
ausgewählt wurden, sind als `selected` markiert. Mit `resolve` sucht das Tool eine einzelne Umgebung anhand der
Umgebungs-ID, der Mount-ID, eines eindeutigen Namens oder eines absoluten Pfads unterhalb eines Mounts (oder unterhalb
des eigenen Arbeitsverzeichnisses) und liefert den Pfad relativ zu dieser Umgebung. `agenstra_context_list` ergänzt die
ausgewählten Umgebungen um Name und Mount-Pfad.

- **Auf den Workspace beschränkt.** Metadaten werden nur für Umgebungen geliefert, die der Controller für den an die
  Verbindung gebundenen Workspace meldet (dieselbe `agents`-Liste aus `agentHandoffRequest`, die auch Übergaben
  verwenden, ohne Übergabeprofile). Verzeichnisse von Agenten außerhalb des Workspaces bleiben anonym; der Manager liest
  nur ihren Mount-Ort lokal.
- **Kein Dateizugriff.** Das Tool schlägt nur in dieser Liste nach: Es liest, listet oder prüft niemals Dateien. Dateien
  liest der Agent mit seinen eigenen (berechtigungsgeprüften) Datei-Tools; der Mount selbst ist schreibgeschützt.
- **Eingeschränkter Modus.** Ohne Controller-Verbindung wird nur die aufrufende Umgebung aufgeführt (mit einer `note`),
  und `agenstra_context_list` liefert nur die reinen Umgebungs-IDs.

### Pläne als Kontext

Chat-Pläne sind eine dritte Kontextart (`plan:<sha>`, sha1 der Plan-ID wie bei Tickets und Wissensknoten). Pläne sind
**agentenspezifisch**: Die Konsole verknüpft nur Pläne der Umgebung des Chats („Kontext auswählen“ → _Plan-Kontext_),
und der Controller liefert Suche, Beschreibung und Inhalt nur für Pläne des anfragenden Agenten (der Manager sendet mit
jedem Request die authentifizierte `agentId`) — Pläne anderer Umgebungen sind von nicht vorhandenen Plänen nicht zu
unterscheiden. Der Inhalt eines Plans nennt den Status und ob die Ausführung begonnen hat (dann nur lesbar), die
ursprüngliche Anfrage und das Markdown des Plans. Pläne werden nie automatisch angereichert.

## Inhaltsänderungen

Die Tools `agenstra_content_*` legen Tickets und Wissensseiten an, ändern, kommentieren und löschen sie und aktualisieren
noch nicht ausgeführte Pläne der Umgebung des Agenten. Sie erhalten dasselbe Kontext-Ticket und werden über
`POST /api/agent-context/tickets/:ticket/changes` (Manager) → `agentContextRequest` mit `op: 'change'` (Controller)
geleitet.

| Tool                              | Änderung                                                               |
| --------------------------------- | ---------------------------------------------------------------------- |
| `agenstra_content_ticket_create`  | Neues Ticket, optional unterhalb eines lesbaren Tickets (`parentRef`)  |
| `agenstra_content_ticket_update`  | Titel, Inhalt, Priorität und / oder Status (`ref`, `revision`)         |
| `agenstra_content_ticket_comment` | Kommentar zu einem lesbaren Ticket                                     |
| `agenstra_content_ticket_delete`  | Ein lesbares Ticket ohne Unteraufgaben löschen (`revision`)            |
| `agenstra_content_page_create`    | Neue Wissensseite oder neuer Ordner, optional in einem lesbaren Ordner |
| `agenstra_content_page_update`    | Titel und / oder Inhalt einer lesbaren Seite (`revision`)              |
| `agenstra_content_page_delete`    | Eine lesbare Seite oder einen leeren Ordner löschen (`revision`)       |
| `agenstra_content_plan_update`    | Titel und / oder Markdown eines lesbaren, nicht ausgeführten Plans     |
| `agenstra_content_change_status`  | Weiter auf eine Änderung im Status `pending` warten (`requestId`)      |

Die Tools verwenden bewusst nicht das Präfix `agenstra_context_*`: Plan-Sitzungen erlauben dieses Präfix (und
beantworten es automatisch) als nur lesende Erkundungs-Tools, daher bleiben Inhalts-Tools dort verweigert.

- **Dieselben Schranken wie beim Lesen.** Nur Elemente, die das Ticket lesen darf (freigegeben oder durch eine Änderung
  desselben Tickets angelegt), werden geändert oder erhalten untergeordnete Elemente; Referenzen werden zuerst, wie bei
  Zugriffsanfragen, auf vollständige SHAs aufgelöst.
- **Kein blindes Überschreiben.** Änderungen und Löschungen übergeben die `revision` aus `agenstra_context_get`; der
  Controller lehnt die Änderung ab (`failed`), wenn sich das Element inzwischen geändert hat. Dafür wird vorab
  freigegebener Prompt-Inhalt erneut per SHA gelesen.
- **Als Agent protokolliert.** Die Aktivität von Tickets und Seiten verwendet den KI-Akteur mit `agentId` und `via`
  (`chat`, `task`, `automation`) im Payload. Board-Aktualisierungen, Benachrichtigungen, Suche und Embeddings laufen wie
  bei Änderungen durch Benutzer, und eine Änderung freigaberelevanter Ticket-Felder macht eine
  Automatisierungsfreigabe ungültig wie eine Bearbeitung durch einen Benutzer.

| Sitzung                                                            | Inhaltsänderungen                                                                                                  |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Sichtbarer Chat                                                    | Rückfrage pro Änderung (Subtyp `context_change`): _Allow once_, _Allow for this chat_, _Deny_                      |
| Läufe wiederkehrender Aufgaben (`-task-*`, unbeaufsichtigt)        | Nur die Operationen, die ein Benutzer für die Aufgabe freigegeben hat (`allowedContentWrites`, Standard: keine)    |
| Ticket-Automatisierung (`-ticket-auto-*`, unbeaufsichtigt)         | Nur die Operationen, die für die Automatisierung des Tickets erlaubt sind (Standard: keine), innerhalb ihres Baums |
| Erkunden / Verfeinern im Plan Mode im Chat (`-plan-*`, nur lesend) | Nie                                                                                                                |
| Prompt-Verbesserung, Erzeugung von Ticket-Inhalten (verborgen)     | Nie                                                                                                                |

- _Allow for this chat_ gilt nur in diesem Chat und nur für weitere Änderungen der **gleichen Operation am selben
  Element** (beim Anlegen: unterhalb desselben übergeordneten Elements).
- Der Ticket-Automatisierung können nur `ticket.create` (Unteraufgaben innerhalb ihres Baums), `ticket.update` (Tickets
  ihres Baums außer dem automatisierten Ticket selbst, dessen Änderung die Freigabe des Laufs aufheben würde) und
  `ticket.comment` erlaubt werden; niemals Löschungen oder Änderungen am Wissen. Die Freischaltung ist eine
  freigaberelevante Einstellung der Automatisierung.
- Bei unbeaufsichtigten Läufen entscheidet der Controller: Beim Anwenden der Änderung liest er die Aufgabe (freigegeben,
  Operation erlaubt, ein aktiver Lauf) bzw. die Automatisierung (genau ein aktiver Lauf des Agenten,
  Operation erlaubt, Ziel im Baum) erneut. Der Manager leitet nur die Quelle der Sitzung weiter, niemals Eingaben des
  Agenten.
- Höchstens 50 Änderungen pro Kontext-Ticket (Runde).
- **Für Pläne gelten die Regeln der Planseite.** `plan.update` gilt nur für Pläne der eigenen Umgebung des Agenten, die
  nie in die Ausführung gegangen sind und gerade nicht entworfen werden (`ready`, `failed`, `cancelled`), und nur unter
  der Bedingung der passenden `revision` — derselbe bedingte Schreibvorgang wie bei einer Bearbeitung durch Benutzer. So
  führt eine Ausführung immer genau die zuletzt gespeicherte Version aus, und ausgeführte Pläne bleiben schreibgeschützt.
  Die Bearbeitung wird in der Aktivität des Plans als _Bearbeitet_ durch den Agenten protokolliert. Aufgaben benötigen
  die ausdrückliche Freischaltung `plan.update`; der Ticket-Automatisierung kann sie nie erlaubt werden.

## Zugriffsentscheidungen

| Sitzung                                                            | Zusätzlicher Zugriff                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Sichtbarer Chat                                                    | Rückfrage wie bei Berechtigungen: _Allow once_, _Allow for this chat_, _Deny_ |
| Ticket-Automatisierung (`-ticket-auto-*`, unbeaufsichtigt)         | Ohne Rückfrage innerhalb des Ticket-Baums gewährt, sonst abgelehnt            |
| Erkunden / Verfeinern im Plan Mode im Chat (`-plan-*`, nur lesend) | Nur der vorab freigegebene Kontext (die Referenzen des Quell-Chats)           |
| Läufe wiederkehrender Aufgaben (`-task-*`, unbeaufsichtigt)        | Nur der vorab freigegebene Kontext                                            |
| Prompt-Verbesserung, Erzeugung von Ticket-Inhalten (verborgen)     | Abgelehnt (nur die Elemente aus dem Prompt sind verfügbar)                    |

Antworten nutzen den bestehenden Endpoint für Berechtigungsantworten (`POST .../permissions/:id/reply`, IDs beginnen mit
`ctx_`).

## Sicherheit

- **Freigaben benennen genaue Elemente.** Zugriffsanfragen werden auf vollständige SHAs aufgelöst, bevor der Benutzer
  gefragt wird (ein kurzer SHA muss genau einem Element entsprechen), und nur diese Elemente werden freigegeben. Inhalte
  werden immer über den freigegebenen SHA abgerufen; ein Präfix, das ein anderes Element teilt, schaltet dieses also nie
  frei.
- **Tickets gelten für eine Runde.** Ein Kontext-Ticket wird widerrufen, sobald die Runde endet, für die es
  ausgestellt wurde.
- **Tickets mit automatischer Freigabe sind an den Prompt der Plattform gebunden.** Tickets von Automatisierungs- und
  Plan-Sitzungen bedienen nur Requests, die zu einem Tool-Aufruf `agenstra_context_*` passen (gleiches Ticket, gleiche
  Argumente), der den Prompt beantwortet, den die Plattform mit diesem Ticket gesendet hat — direkt oder in einem
  Subagenten, den ein `task`-Aufruf dieser Antwort gestartet hat. Dies wird aus dem OpenCode-Event-Stream des Workers
  abgeleitet (Nachrichtenherkunft); Prompts oder Kind-Sitzungen, die ein Hintergrundprozess über die OpenCode-API
  einschleust, und Tickets, die in andere Prozesse kopiert wurden, sind nutzlos.
- **Automatische Freigaben sind begrenzt.** In verborgenen Sitzungen kann niemand antworten. Über zusätzlichen Kontext
  entscheidet daher ein Geltungsbereich, den der Controller aus dem ableitet, was die Plattform dem Lauf freigegeben hat
  (niemals aus Eingaben des Agenten): Die unbeaufsichtigte **Ticket-Automatisierung** darf Tickets aus demselben
  Ticket-Baum wie ihr Ticket lesen; **Pläne** und **Aufgabenläufe** erhalten nichts über ihren vorab freigegebenen
  Kontext hinaus. Alles andere wird abgelehnt.
- **Verbleibende Einschränkung:** Ein Prozess mit Codeausführung im Worker (z. B. über bash in einem sichtbaren Chat
  gestartet) kann das Passwort des OpenCode-Servers lesen, OpenCode-Sitzungen steuern und so erhalten, was eine
  verborgene Sitzung automatisch lesen darf — höchstens den oben genannten Geltungsbereich. Schränken Sie die
  Codeausführung in sichtbaren Chats ein (OpenCode-Berechtigungen, isolierte Sandbox, Egress), wo dies wichtig ist.

- **Kontext-Tickets** sind zufällig, an einen Agenten und eine Chat-Sitzung gebunden, verfallen nach 2 h ohne Nutzung
  und werden nur zusammen mit dem **Kontext-Token** des Agenten akzeptiert (`HMAC(AGENT_CONTEXT_TOKEN_SECRET, agent id +
credential hash)`). Produktive Manager benötigen ein eigenes Secret mit mindestens 32 Zeichen (ohne dieses bleibt
  der Kontext-MCP deaktiviert); nur Entwicklungs- und Testläufe greifen auf `ENCRYPTION_KEY` zurück. Tickets anderer
  Agenten sind von unbekannten Tickets nicht zu unterscheiden.
- Die Kontext-API (`/api/agent-context/*`) umgeht die Guards für die Benutzerauthentifizierung und akzeptiert
  **ausschließlich** Agent-Token.
- Der Controller beantwortet `agentContextRequest` nur innerhalb des Workspaces (Clients), der an die Verbindung
  gebunden ist, und leitet das Event nie an Browser weiter.
- Der MCP-Server gehört root und ist im Worker schreibgeschützt (`/opt/agenstra/mcp`).

## Bereitstellung

- **Repository-Compose** (`apps/agenstra/backend-agent-manager/docker-compose.yaml`) aktiviert ihn standardmäßig
  (`AGENT_CONTEXT_MCP_MANAGER_URL=http://agent-manager-api:3000/api` auf der Bridge `agent-manager-network`).
- **Bereitgestellte Manager** (Server-Bereitstellung durch den Controller, Decabill-cloud-init) setzen
  `AGENT_DOCKER_NETWORK`, `AGENT_CONTEXT_MCP_MANAGER_URL` und ein zufälliges `AGENT_CONTEXT_TOKEN_SECRET` pro Host
  automatisch für **neue** Hosts.
- **Bestehende Hosts** behalten den Inline-Fallback, bis diese drei Variablen in `/opt/agent-manager/docker-compose.yml`
  (`backend-agent-manager.environment`) ergänzt und der Stack neu gestartet wurde. Agenten übernehmen den MCP-Server bei
  der nächsten Synchronisierung der OpenCode-Konfiguration; Worker, die vor der Änderung erstellt wurden, treten dem
  Netzwerk bei, sobald sie das nächste Mal neu erstellt werden.

## Bereitstellung

- **Repository-Compose** (`apps/agenstra/backend-agent-manager/docker-compose.yaml`) und **bereitgestellte Manager**
  (Server-Bereitstellung durch den Controller auf Hetzner / DigitalOcean, Decabill-cloud-init) setzen
  `AGENT_DOCKER_NETWORK=agent-manager-network`, `AGENT_CONTEXT_MCP_MANAGER_URL=http://agent-manager-api:<port>/api` und
  ein zufälliges `AGENT_CONTEXT_TOKEN_SECRET` pro Host. So treten neue Worker der Manager-Bridge bei und übernehmen den
  Kontext-MCP bei ihrer ersten Konfigurationssynchronisierung.
- **Bereits bereitgestellte Hosts** werden nicht geändert (cloud-init läuft nur einmal). Ergänzen Sie die drei Variablen
  in `/opt/agent-manager/docker-compose.yml` und führen Sie `docker compose up -d` aus; bestehende Worker wechseln bei
  ihrer nächsten Neuerstellung auf die Bridge. Bis dahin fügt der Manager den Kontext weiterhin direkt ein.

## Fallback (unverändertes Verhalten)

Der Manager fügt den Kontext genau wie bisher direkt ein (Block `<hidden-context>`), sobald der MCP-Modus nicht
vollständig verfügbar ist:

- `AGENT_CONTEXT_MCP_MANAGER_URL` ist nicht gesetzt, `AGENT_CONTEXT_MCP_ENABLED=false` oder es fehlt das Token-Secret;
- dem Worker-Image fehlt das Label `io.agenstra.context-mcp=1` (ältere Images);
- OpenCode meldet den Server `agenstra` nicht als `connected` (der Server beendet sich beim Start, wenn der Manager nicht
  erreichbar oder das Token ungültig ist).

Der Server `agenstra` ist in der MCP-Statusliste der Konsole ausgeblendet und kann nicht durch geschichtete
Konfiguration überschrieben werden (er wird nach der MCP-Filterung per Allow-/Deny-Liste eingefügt).

Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#agent-context-mcp) und
[Egress-Filterung](../features/egress-filtering.md) (Ausnahme der Plattform für die Kontext-API).
