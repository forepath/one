<!-- nav: Agentenaufgaben -->

# Agentenaufgaben

Mit wiederkehrenden Aufgaben erledigt eine Umgebung (Agent) etwas nach Zeitplan: einen täglichen Bericht, eine
wöchentliche Prüfung der Abhängigkeiten, einen stündlichen Health-Check. Eine Aufgabe besteht aus einem Prompt und
einem Cron-Zeitplan. Ist sie fällig, führt der Agent sie unbeaufsichtigt in einer verborgenen Sitzung aus. Das Ergebnis
erscheint als strukturierte Karte im **Hauptchat** des Agenten, genau wie bei Läufen der Ticket-Automatisierung.

Sie verwalten Aufgaben auf zwei Wegen:

- **Konsole** `/tasks/:clientId` (Seitenleiste **Aufgaben**) mit derselben Workspace-Auswahl wie bei Tickets und Seiten.
- **Der Agent selbst** über den Plattform-MCP-Server `agenstra` (Tools `agenstra_tasks_*`). Bitten Sie den Agenten im
  Chat darum, z. B. „prüfe werktags um neun die offenen Pull Requests und fasse sie zusammen“. Ein Agent sieht und
  ändert nur seine **eigenen** Aufgaben.

## Voraussetzungen

- Workspace-Zugriff (dieselbe Regel wie bei Tickets und Chat-Plänen) und für PATs der Scope `agent_chats:read` /
  `agent_chats:write`, denn Aufgaben sind Prompts, die der Agent ausführt.
- Ein Modell (`provider/model`) pro Aufgabe. Legt der Agent eine Aufgabe ohne Modell an, verwendet sie das Modell des
  Chats, in dem er darum gebeten wurde.
- Für vom Agenten verwaltete Aufgaben: Der [Agent Context MCP](../ai-agents/context-mcp.md) muss für die Umgebung
  aktiv sein (Manager-URL, Token-Secret, Worker-Image mit dem mitgelieferten Server). Die Verwaltung in der Konsole
  funktioniert auch ohne ihn.

## Ablauf

```mermaid
sequenceDiagram
    participant U as Konsole
    participant O as OpenCode (Worker)
    participant X as agenstra MCP (Worker)
    participant M as Agent Manager
    participant C as Agent Controller
    participant Q as BullMQ (Valkey)

    U->>C: REST /clients/:clientId/agents/:agentId/tasks
    O->>X: agenstra_tasks_create(...)
    X->>M: POST /api/agent-context/tasks (Agent-Token)
    M->>C: agentTaskRequest (Socket.IO-Ack, Workspace der Verbindung, authentifizierter Agent)
    C->>C: prüfen, agent_tasks speichern (next_run_at)
    Q->>C: agent-task.coordinator (alle 30 s)
    C->>Q: agent-task.unit pro fälligem Termin
    Q->>C: agent-task.unit
    C->>M: Chat (verborgene Sitzung -task-{taskId}, unbeaufsichtigt)
    M-->>C: Ergebnis
    C-->>U: agentTaskRunChatUpsert (Karte im Hauptchat) + agentTaskUpsert (/tasks)
```

## Freigabe

Läufe sind unbeaufsichtigt und jede Berechtigung ist erlaubt (wie bei der Ticket-Automatisierung). Eine Aufgabe läuft
daher erst, wenn ein Workspace-Benutzer freigegeben hat, was sie tut: Titel, Prompt, Modell, Zeitplan, erlaubte
Übergabe-Umgebungen, erlaubte Inhaltsänderungen und erlaubte CI-Aktionen (der Titel ist Teil des Lauf-Prompts):

- Aufgaben, die in der Konsole angelegt oder mit dem Konsolen-Editor gespeichert werden (der alle diese Felder
  übermittelt), gibt dieser Benutzer damit frei. Teilweise Änderungen durch Benutzer (z. B. der Schalter
  **Aktiviert**) geben nie Inhalte frei, die der Benutzer nicht übermittelt hat.
- Aufgaben, die der **Agent** anlegt, und jede Änderung des Agenten an Titel, Prompt, Modell, Zeitplan, erlaubten
  Übergabe-Umgebungen, erlaubten Inhaltsänderungen oder erlaubten CI-Aktionen (oder ein erneutes Aktivieren)
  warten auf Freigabe: Die Seite `/tasks` zeigt **Freigabe ausstehend** und eine Schaltfläche **Freigeben**
  (`POST /clients/:clientId/agents/:agentId/tasks/:taskId/approval` mit dem geprüften `updatedAt`; wurde die Aufgabe
  zwischenzeitlich geändert, wird die Freigabe mit `409` abgelehnt). Nicht freigegebene Aufgaben werden nie eingeplant
  oder ausgeführt, auch nicht mit **Jetzt ausführen**. Beim Deaktivieren bleibt die Freigabe erhalten.
- Manuelle Läufe, die der Agent anfordert (`agenstra_tasks_run`), halten das Mindestintervall ein. Läufe lassen sich
  so nicht verketten.
- Eine Aufgabe hat nie mehr als einen aktiven Lauf, also einen laufenden oder einen, der auf die Antwort einer
  Übergabe wartet (Datenbank-Constraint).
- Enthält **Erlaubte Übergabe-Umgebungen** Einträge, sagt der Freigabehinweis klar, dass die Aufgabe ohne Rückfrage
  Arbeit an sie übergeben kann. Mit der Freigabe der Aufgabe geben Sie auch das frei (siehe
  [Übergaben aus Aufgabenläufen](#übergaben-aus-aufgabenläufen)).

## Planung und Zuverlässigkeit

- Maßgeblich ist `agent_tasks.next_run_at`. Der Koordinator sperrt fällige Zeilen (`FOR UPDATE SKIP LOCKED`), stellt
  pro Termin einen Unit-Job in die Queue und setzt `next_run_at` in derselben Transaktion weiter. Schlägt das
  Einreihen fehl, wird die Übernahme zurückgerollt und beim nächsten Tick erneut versucht.
- Jeder Termin ist durch `(task_id, scheduled_for)` eindeutig bestimmt: Die BullMQ-Job-ID ist stabil und
  `agent_task_runs` hat einen Unique-Constraint. Retries und doppelte Koordinator-Ticks führen denselben Termin daher
  nie zweimal aus.
- Termine, die verpasst wurden, während der Controller nicht lief, werden zu **einem** Nachhollauf zusammengefasst.
- Eine Aufgabe läuft nie zweimal gleichzeitig. Fällige Termine werden übersprungen, solange ein Lauf aktiv ist oder auf
  die Antwort einer Übergabe wartet. Runden, die länger als `AGENT_TASK_RUN_TIMEOUT_MS` (plus Kulanzzeit) dauern,
  werden als fehlgeschlagen markiert. Ein Lauf, der auf eine Übergabe wartet, ist durch
  `AGENT_TASK_HANDOFF_WAIT_TIMEOUT_MS` begrenzt.
- Cron-Ausdrücke haben fünf Felder und werden in der IANA-Zeitzone der Aufgabe ausgewertet (Standard `UTC`). Zwischen
  zwei Terminen müssen mindestens `AGENT_TASK_MIN_INTERVAL_MINUTES` liegen. Jeder Agent hat höchstens
  `AGENT_TASKS_MAX_PER_AGENT` Aufgaben.
- **Jetzt ausführen** (Konsole oder `agenstra_tasks_run`) reiht einen manuellen Termin ein. Das funktioniert auch bei
  pausierten Aufgaben.

## Läufe

- Läufe verwenden den Automatisierungsagenten der Plattform mit dem Regelsatz für unbeaufsichtigte Sitzungen (keine
  Berechtigungsabfragen, wie bei der Ticket-Automatisierung) und die Sitzung `-task-{taskId}`. Alle Läufe einer Aufgabe
  teilen sich diese Sitzung, sodass der Agent seine früheren Läufe sieht.
- Der Lauf-Prompt enthält Titel, Zeitplan und Anweisungen der Aufgabe. Die Anweisungen müssen für sich allein
  verständlich sein, weil der sichtbare Chatverlauf nicht Teil der Aufgabensitzung ist.
- Läufe erhalten nur ihren vorab gewährten Kontext (Workspace und Umgebung). Weitere Anfragen nach Tickets oder Wissen
  werden abgelehnt, weil sie während eines Laufs niemand freigeben kann.
- Läufe ändern Tickets und Wissensseiten (`agenstra_content_*`) nur mit den Operationen, die unter **Erlaubte Ticket- /
  Wissensänderungen** aufgeführt sind (`allowedContentWrites`, standardmäßig keine; z. B. `ticket.create`,
  `ticket.comment`). Sie gehören wie der Prompt zu den freigegebenen Inhalten (der Freigabehinweis nennt sie), der
  Lauf-Prompt listet sie auf, und der Controller prüft sie bei jeder Änderung erneut: Aufgabe freigegeben, Operation
  erlaubt, Lauf aktiv. Bestehende Elemente muss der Lauf außerdem lesen dürfen. Siehe
  [Agent Context MCP](../ai-agents/context-mcp.md#inhaltsänderungen).
- Läufe starten bzw. brechen Deployment-Läufe (`agenstra_deployments_trigger` / `agenstra_deployments_cancel_run`) nur
  mit den Operationen ab, die unter **Erlaubte CI-Aktionen** aufgeführt sind (`allowedDeploymentOperations`,
  standardmäßig keine; `deployment.trigger`, `deployment.cancel`). Wie Inhaltsänderungen gehören sie zu den
  freigegebenen Inhalten, stehen im Lauf-Prompt und werden vom Controller erneut geprüft (Aufgabe freigegeben,
  Operation erlaubt, Lauf aktiv). Zusätzlich gelten die Workflow-Regeln (aktivierter und freigegebener Workflow, der
  für die Umgebung verfügbar ist, `agentTriggerEnabled`, Standard-Ref, definierte Eingaben). Ein Agent kann sie mit
  `agenstra_tasks_update` vorschlagen. Die Aufgabe wartet dann erneut auf Freigabe. Siehe
  [Deployments](./deployment.md#aktionen-und-freigaben-von-umgebungen).
- Läufe werden wie im Plan Mode gestreamt und enden mit der abschließenden Antwort des Agenten. Jedes Chat-Ereignis der
  Runde (Prompt, Denkschritte, Tool-Aufrufe, Antwort; ohne Streaming-Deltas, lange Zeichenketten gekürzt) wird am Lauf
  gespeichert und auf der Detailseite unter `/tasks` als **Sitzungsverlauf** der Aufgabe angezeigt (**Aufgabe
  anzeigen** auf einer Chat-Karte springt zu diesem Lauf). Die Chat-Karte selbst zeigt nur Status, Auslöser und
  Zeitplan. Das Ende der abschließenden Antwort (bis zu 4.000 Zeichen) bleibt für `agenstra_tasks_get` erhalten. Die
  Nutzung wird als Interaktionsart `agent_task_run` erfasst.

## Übergaben aus Aufgabenläufen

Ein Lauf kann Arbeit an einen anderen Agenten des Workspace übergeben, aber nur an Agenten, die ein Benutzer für die
Aufgabe freigegeben hat:

- **Erlaubte Übergabe-Umgebungen** (`allowedHandoffAgentIds`, standardmäßig keine) legen Sie im Aufgabenformular fest
  (nur andere Agenten desselben Workspace), oder der Agent schlägt sie über `agenstra_tasks_create` /
  `agenstra_tasks_update` vor. Sie gehören wie der Prompt zu den freigegebenen Inhalten: Der Vorschlag des Agenten
  wirkt erst, wenn ein Benutzer die Aufgabe erneut freigegeben hat.
- Der Lauf-Prompt nennt die freigegebenen Agenten. `agenstra_handoff_create` aus dem Lauf wird nur angenommen, solange
  die Aufgabe freigegeben ist, der Lauf aktiv ist und das Ziel auf der Liste steht und noch zum Workspace gehört. Pro
  Lauf kann eine Übergabe offen sein, insgesamt `AGENT_TASK_RUN_MAX_HANDOFFS` (3). Die Plattform ermittelt den Lauf aus
  dessen eigener Sitzung, nie aus Angaben des Modells.
- Endet die Runde des Laufs mit einer offenen Übergabe, ist der Lauf nicht beendet, sondern **Wartet auf Übergabe**
  (`awaiting_handoff`). Die Antwort wird in die eigene Sitzung des Laufs zugestellt. Der Lauf reagiert darauf (als Teil
  seines Sitzungsverlaufs, angezeigt mit einer Antwortkarte, die auf den Übergabe-Chat des Ziels verlinkt) und endet
  dann oder wartet auf die nächste Übergabe.
- Gibt es das Ziel nicht mehr, schlägt die Übergabe fehl oder hat der Lauf länger als
  `AGENT_TASK_HANDOFF_WAIT_TIMEOUT_MS` gewartet, erhält der Lauf die Fehlermeldung auf demselben Weg, entscheidet, wie
  es weitergeht, und endet normal.
- Der Übergabe-Chat des Ziels verlinkt zurück auf den Lauf und kann die Aufgabe nicht weitergeben. Für Übergaben
  erhalten Läufe keine zusätzlichen Kontextfreigaben. Siehe
  [Agentenübergaben](./agent-handoffs.md#übergaben-aus-aufgabenläufen).

## Agent-Tools

| Tool                    | Zweck                                                                  |
| ----------------------- | ---------------------------------------------------------------------- |
| `agenstra_tasks_list`   | Die Aufgaben des Agenten mit Zeitplan, nächstem / letztem Lauf, Status |
| `agenstra_tasks_get`    | Eine Aufgabe mit ihren letzten Läufen und deren Ausgabe                |
| `agenstra_tasks_create` | Aufgabe anlegen (`title`, `prompt`, `cronExpression`, …)               |
| `agenstra_tasks_update` | Felder einer Aufgabe ändern, z. B. pausieren (`enabled=false`)         |
| `agenstra_tasks_delete` | Aufgabe samt Laufhistorie löschen                                      |
| `agenstra_tasks_run`    | Sofortigen Lauf einreihen                                              |

In sichtbaren Chats folgen die Tools der OpenCode-Berechtigungskonfiguration der Umgebung. Fragt die Konfiguration vor
MCP-Tool-Aufrufen nach, kann der Benutzer jede Änderung bestätigen. Schreibgeschützte Plan-Sitzungen können die Tools
nicht verwenden.

## Sicherheit

- Der Manager nimmt Aufgabenaufrufe nur mit dem Kontext-Token des Agenten an und leitet sie mit der
  **authentifizierten** Agent-ID weiter. Der Controller beschränkt jede Abfrage auf den Workspace, der an die
  Manager-Verbindung gebunden ist, und auf diesen Agenten. Aufgaben anderer Agenten oder Workspaces sind von nicht
  vorhandenen nicht zu unterscheiden.
- Der Controller beantwortet `agentTaskRequest` nur auf seinen eigenen Manager-Verbindungen und leitet die Nachricht nie
  an Browser weiter.
- Konsolen-Routen erfordern Workspace-Zugriff. Wird ein Workspace gelöscht, werden auch seine Aufgaben und Läufe
  gelöscht.
- Erlaubte Übergabe-Umgebungen werden beim Speichern und erneut bei jeder Übergabe eines Laufs gegen den Workspace
  geprüft. Eine Übergabeantwort kann nie die Aufgabe, ihre Freigabe, ihren Zeitplan oder die erlaubten Agenten ändern
  (der Lauf ist ein Agent wie jeder andere: Seine eigenen Änderungen an der Aufgabe heben die Freigabe auf).
- Persönliche Zugriffstoken, die eine Aufgabe anlegen, ändern oder freigeben, benötigen zusätzlich den entsprechenden
  Scope jeder Operation, die die Aufgabe gewährt (`tickets:write`, `knowledge:write`, `agent_chats:write`,
  `deployments:write`, `agents:read` für Übergabe-Agenten). Siehe [Authentifizierung](./authentication.md#scope-modell).

## Webhooks

`agent_task.created`, `agent_task.updated` (einschließlich Freigaben sowie Aktivieren / Deaktivieren) und
`agent_task.deleted` für Änderungen an Aufgaben durch Benutzer, API-Clients und den Agenten; `agent_task_run.created`
und `agent_task_run.completed` (Ergebnis in `status`) für Läufe. Payloads enthalten nie Titel, Prompt, Ausgabe oder
Transkript. Siehe [Webhooks](./webhooks.md).

## REST-API (Controller)

| Methode  | Route                                                       | Zweck                                                        |
| -------- | ----------------------------------------------------------- | ------------------------------------------------------------ |
| `GET`    | `/clients/:clientId/agent-tasks?agentId=`                   | Aufgaben des Workspace / eines Agenten                       |
| `POST`   | `/clients/:clientId/agents/:agentId/tasks`                  | Anlegen                                                      |
| `GET`    | `/clients/:clientId/agents/:agentId/tasks/:taskId`          | Aufgabe mit letzten Läufen                                   |
| `PATCH`  | `/clients/:clientId/agents/:agentId/tasks/:taskId`          | Ändern                                                       |
| `DELETE` | `/clients/:clientId/agents/:agentId/tasks/:taskId`          | Löschen                                                      |
| `GET`    | `/clients/:clientId/agents/:agentId/tasks/:taskId/runs`     | Laufhistorie (`limit` ≤ 50, `includeTranscript`)             |
| `POST`   | `/clients/:clientId/agents/:agentId/tasks/:taskId/runs`     | Jetzt ausführen (`202`, `queued`; nur freigegebene Aufgaben) |
| `POST`   | `/clients/:clientId/agents/:agentId/tasks/:taskId/approval` | Vom Agenten angelegte / geänderte Aufgabe freigeben          |

## Konfiguration

Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#agentenaufgaben).
