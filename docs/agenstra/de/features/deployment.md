<!-- nav: Deployments -->

# Deployments

Mit Workspace-Deployments führt ein Workspace seine CI/CD-Pipelines aus Agenstra heraus aus: GitHub-Actions-Workflows,
GitLab-CI-Pipelines und Jenkins-Jobs. Der Agent-Controller verwaltet die Definitionen, den Verlauf der Läufe und den
Live-Status; die eigentliche Arbeit erledigt weiterhin der CI/CD-Provider.

Drei Bausteine:

- **Verbindungen** (Instanz-Administratoren, Konsole **Verbindungen → CI/CD**, `/connections/deployments`): Zugangsdaten
  für ein GitHub-, GitLab- oder Jenkins-Konto, freigegeben für alle Workspaces oder für ausgewählte.
- **Workflows** (Workspace-Administratoren, Konsolenseite **Pipelines** / Seitenleiste **Pipelines**, wo sie
  **Pipelines** heißen, `/pipelines/:clientId`): „was ausgeführt wird“, aufbauend auf einer Verbindung: Repository,
  Provider-Workflow, Standard-Ref und Eingaben. Ein Workflow steht allen Umgebungen des Workspace zur Verfügung
  (`global`) oder ist ausgewählten Umgebungen zugewiesen.
- **Läufe**: jeder Auslöser aus der Konsole, der API oder einer Umgebung sowie Läufe, die direkt beim Provider gestartet
  wurden (importiert als `external`). Ihr Status wird bis zum Abschluss abgefragt und live an die Konsole übertragen.

Umgebungen (Agents) sehen die für sie verfügbaren Workflows über den Plattform-MCP-Server `agenstra`
(Tools `agenstra_deployments_*`) und dürfen Läufe starten und abbrechen, wenn der Workflow das erlaubt.

## Voraussetzungen

- **Verbindungen**: ein globaler Administrator (oder Authentifizierung per API-Schlüssel). PATs brauchen zusätzlich zur
  Administratorrolle `connections:admin`.
- **Workflows und Durchsuchen von Verbindungen**: Verwaltungszugriff auf den Workspace (Workspace-Administrator oder
  -Ersteller, Sitzung eines globalen Administrators, API-Schlüssel). PATs brauchen `deployments:write`.
- **Läufe** (Verlauf, Auslösen, Abbrechen, Synchronisieren, Logs): Zugriff auf den Workspace (jedes Mitglied). PATs
  brauchen `deployments:read` zum Lesen und `deployments:write` zum Auslösen, Abbrechen oder Synchronisieren.
- **Agent-Zugriff**: Das [Agent Context MCP](../ai-agents/context-mcp.md#deployments) muss für die Umgebung aktiv sein.
  Konsole und API funktionieren auch ohne.
- `ENCRYPTION_KEY` auf dem Controller (Zugangsdaten von Verbindungen werden AES-256-GCM-verschlüsselt gespeichert).
- Netzwerkzugriff vom Controller auf die Provider-API (`https://api.github.com`, `https://gitlab.com` oder Ihre
  selbst gehostete Instanz, die Jenkins-URL). Umgebungen kommunizieren für Deployments nie mit dem Provider.

| Scope               | Umfasst                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `connections:admin` | `/connections/deployments/*` (und `/connections/atlassian/*`); zusätzlich ist die Administratorrolle erforderlich                     |
| `deployments:read`  | Workflows und Läufe auflisten / abrufen, Jobs und Logs von Läufen; Live-Socket-Events `deployment*`                                   |
| `deployments:write` | Auslösen, Abbrechen, Synchronisieren; Workflows anlegen / ändern / löschen und Verbindungen durchsuchen (mit Workspace-Administrator) |

## Konzepte

### Verbindungen

Eine Verbindung enthält den Provider, eine optionale Basis-URL, die Authentifizierungsvariante und die Zugangsdaten:

| Provider | `provider` | Authentifizierungsvarianten (`authType`, erste = Standard)           | Standard der Basis-URL                                |
| -------- | ---------- | -------------------------------------------------------------------- | ----------------------------------------------------- |
| GitHub   | `github`   | `app` (GitHub App: `appId`, `installationId`, `privateKey`), `token` | `https://api.github.com` (GHE: `https://host/api/v3`) |
| GitLab   | `gitlab`   | `token` (Personal, Group oder Project Access Token)                  | `https://gitlab.com` (API unter `{base}/api/v4`)      |
| Jenkins  | `jenkins`  | `token` (`username` + API-Token)                                     | keiner, `baseUrl` ist erforderlich                    |

Installierte [Pakete](./packages.md) können weitere Provider hinzufügen. `GET /connections/deployments/providers` nennt alle
und was eine Verbindung jeweils braucht. Eine Verbindung, deren Paket nicht mehr installiert ist, bleibt in der Liste, lässt
sich aber nicht verwenden.

- Secrets (`token`, `privateKey`) sind **nur schreibbar**: Sie werden nie zurückgegeben, geloggt, indexiert oder in
  Fehlermeldungen aufgenommen. Antworten enthalten nur nicht geheime Kennungen (`appId`, `installationId`, `username`).
- Wird eine Verbindung ohne Secrets aktualisiert, bleiben die gespeicherten erhalten. Ein Wechsel von `authType`
  erfordert die Secrets der neuen Variante. Der Provider lässt sich nicht ändern.
- Basis-URLs müssen absolute `http(s)`-URLs ohne Zugangsdaten, Query oder Fragment sein.
- **Workspace-Zugriff**: `workspaceAccess: all` (Standard) gibt die Verbindung für alle Workspaces frei;
  `selected` beschränkt sie auf `allowedClientIds` (mindestens einer, höchstens 500). Wird ein Workspace später
  entfernt, sind seine Workflows auf dieser Verbindung nicht mehr nutzbar: Auslösen, Abbrechen, Logs und Durchsuchen
  antworten mit `403 Connection not available for this workspace`, und die Statusabfrage überspringt sie.
- **Test**: `POST /connections/deployments/:id/test` ruft den Provider auf (GitHub App: Repositories der Installation;
  GitHub-PAT: `/user`; GitLab: `/user`; Jenkins: `/me/api/json`) und speichert `lastTestStatus` (`ok`, `failed`,
  `untested`), eine bereinigte `lastTestMessage` (höchstens 512 Zeichen) und `lastTestedAt`. So zeigt die
  Administratorliste, ob eine Verbindung funktioniert.
- Eine Verbindung, die von Workflows verwendet wird, lässt sich nicht löschen (`409 Connection is used by N deployment workflows`).

### Workflows

| Feld                  | Bedeutung                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `connectionId`        | Verbindung, die der Workspace nutzen darf                                                                                   |
| `name`, `description` | Anzeigename (≤ 200) und Beschreibung (≤ 2.000)                                                                              |
| `repository`          | GitHub `owner/repo`, GitLab-Projekt-ID oder -Pfad, vollständiger Jenkins-Job-Name (`folder/job`)                            |
| `workflow`            | Dateiname oder ID des GitHub-Workflows (für GitHub erforderlich); `null` für GitLab und Jenkins                             |
| `defaultRef`          | Branch oder Tag, der verwendet wird, wenn ein Auslöser keinen nennt; sonst der Standard-Branch des Repositorys              |
| `defaultInputs`       | GitHub-Eingaben für `workflow_dispatch`, GitLab-Pipeline-Variablen, Jenkins-Build-Parameter (≤ 25, pro Lauf überschreibbar) |
| `scope`               | `global` (alle Umgebungen des Workspace) oder `environments` (nur `agentIds`, 1 bis 100 Umgebungen)                         |
| `agentTriggerEnabled` | Ob verfügbare Umgebungen Läufe über MCP **auslösen und abbrechen** dürfen (Standard `false`: nur lesen)                     |
| `enabled`             | Deaktivierte Workflows lassen sich nicht auslösen (`409`) und sind für Umgebungen ausgeblendet                              |

Schreibgeschützte Felder: `approvalStatus` (`approved` / `pending`), `approvedAt`, `createdBy` / `updatedBy` (`user` oder
`agent`) und `createdByAgentId` (die Umgebung, die den Workflow vorgeschlagen hat); siehe
[Aktionen und Freigaben von Umgebungen](#aktionen-und-freigaben-von-umgebungen).

`agentIds` müssen Umgebungen des Workspace sein. Die Workflow-Liste lässt sich nach `agentId` filtern; dann liefert sie
die Workflows, die dieser Umgebung zur Verfügung stehen (globale sowie die ihr zugewiesenen). Workflows enthalten außerdem
den Status ihres letzten Laufs (`lastRunStatus`, `lastRunConclusion`, `lastRunAt`). Das Löschen eines Workflows löscht
seine Läufe; das Löschen eines Workspace löscht seine Workflows.

### Global oder Zuweisung zu Umgebungen

- **Globale** Workflows werden allen Umgebungen des Workspace angeboten, zum Beispiel ein gemeinsames Staging-Deployment.
- **Umgebungs**-Workflows werden nur den zugewiesenen Umgebungen angeboten, zum Beispiel das Deployment des Dienstes,
  an dem eine Umgebung arbeitet.
- Konsolenbenutzer mit Zugriff auf den Workspace können jeden aktivierten Workflow unabhängig vom Scope auslösen. Ein
  Auslöser, der eine `agentId` nennt, erfasst den Lauf für diese Umgebung und wird nur akzeptiert, wenn der Workflow
  global oder ihr zugewiesen ist (`403 This workflow is not available to the environment`).

### Berechtigung zum Auslösen durch Agents

Umgebungen haben immer Lesezugriff auf die aktivierten, freigegebenen Workflows, die ihnen zur Verfügung stehen, und auf
deren Läufe (Status, Jobs, Logs). Läufe starten und abbrechen dürfen sie nur, wenn `agentTriggerEnabled` eingeschaltet
ist (sonst `403 This workflow does not allow environments to trigger or cancel runs`) **und** die Aktion selbst
freigegeben ist: durch den Benutzer in einem sichtbaren Chat oder durch eine ausdrückliche Zustimmung in der Aufgaben- /
Ticket-Automatisierung für unbeaufsichtigte Läufe (siehe
[Aktionen und Freigaben von Umgebungen](#aktionen-und-freigaben-von-umgebungen)).

Auslöser von Umgebungen sind an die Konfiguration des Workspace gebunden: Sie führen immer die Standard-Ref des Workflows
aus (`defaultRef` oder, falls keine gesetzt ist, den Standard-Branch des Repositorys) und dürfen nur Eingaben
überschreiben, die der Workflow in `defaultInputs` definiert. Jede andere Ref und jeder andere Eingabename wird mit 403
abgelehnt. Umgebungen können Branches pushen; eine freie Ref würde ihnen also erlauben, eine geänderte Workflow-Datei oder
Pipeline mit den Secrets des Deployments auszuführen, und freie Eingaben würden beliebige Pipeline-Variablen zulassen.
Konsolenbenutzer (Workspace-Mitglieder mit `deployments:write`) dürfen weiterhin jede Ref und beliebige Eingaben wählen.

## Aktionen und Freigaben von Umgebungen

Umgebungen (der MCP-Server `agenstra` eines Workers) können zweierlei mit Deployments tun: **Lauf-Aktionen** anfordern
(`deployment.trigger`, `deployment.cancel`) für Workflows, die sie verwenden dürfen, und **Workflows für sich selbst
verwalten**, so wie sie ihre eigenen [Aufgaben](./agent-tasks.md) verwalten. Beides unterliegt Freigaben durch
Workspace-Benutzer.

### Lauf-Aktionen: Wer gibt frei

| Sitzung                                              | `deployment.trigger` / `deployment.cancel`                                                                                                                                                                                                                                                                |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sichtbarer Chat                                      | Der Benutzer entscheidet jede Aktion in einer Abfrage im Stil einer Berechtigungsanfrage (Workflow-Name, Repository, Ref; beim Abbrechen der Lauf). „Für diesen Chat erlauben“ deckt weitere Aktionen derselben Operation auf demselben Workflow ab; das Tool antwortet in der Zwischenzeit mit `pending` |
| Lauf einer wiederkehrenden Aufgabe (unbeaufsichtigt) | Nur die Operationen, die ein Benutzer für die Aufgabe freigegeben hat (`allowedDeploymentOperations`, Standard keine, freigegebener Inhalt der Aufgabe)                                                                                                                                                   |
| Lauf einer Ticket-Automatisierung (unbeaufsichtigt)  | Nur die Operationen, die in den Automatisierungseinstellungen des Tickets erlaubt sind (`allowedDeploymentOperations`, Standard keine, freigaberelevant wie die übrigen Einstellungen)                                                                                                                    |
| Pläne und andere verborgene Hilfssitzungen           | Nie (`denied`)                                                                                                                                                                                                                                                                                            |

Der Manager entscheidet anhand des Kontext-Tickets des Prompts (nie anhand von Agent-Eingaben) und leitet die Aktion mit
ihrer `source` weiter (`chat`, `task` + `taskId`, `automation`). Der Controller prüft die Quelle erneut gegen seine
eigenen Datensätze:

- `chat`: vom Benutzer entschieden;
- `task`: Die Aufgabe (ID, Workspace, Umgebung) muss freigegeben sein, die Operation in `allowedDeploymentOperations`
  aufführen und einen laufenden Lauf haben (sonst `403`, mit dem Hinweis, die Operation über `agenstra_tasks_update`
  vorzuschlagen);
- `automation`: Die Umgebung muss genau einen laufenden Automatisierungslauf haben, dessen Ticket die Operation erlaubt.

Eine fehlende Quelle wird mit `400` abgelehnt, eine unbekannte mit `403`. Die Workflow-Regeln gelten in jedem Fall
zusätzlich: aktiviert und freigegeben, für die Umgebung verfügbar, `agentTriggerEnabled`, nur Standard-Ref, nur
definierte Eingaben.

### Workflows, die eine Umgebung für sich selbst verwaltet

Über `agenstra_deployments_list_connections`, `_create_workflow`, `_update_workflow` und `_delete_workflow` schlägt eine
Umgebung Workflows für den eigenen Gebrauch vor und pflegt sie:

- **Erzwungene Zuweisung.** Ein angelegter Workflow hat immer `scope: environments` mit nur der anlegenden Umgebung in
  `agentIds` (`createdBy: agent`, `createdByAgentId`); `scope` / `agentIds` werden als Eingabe nicht akzeptiert. Eine
  Umgebung kann höchstens 25 Workflows pro Workspace vorschlagen.
- **Dieselbe Validierung wie im Konsolen-Editor** (Grenzen, GitHub braucht `workflow`, Eingaben); die Verbindung muss für
  den Workspace nutzbar sein (andere Verbindungen antworten mit `404`). Verbindungsoptionen zeigen nur `id`, `label`,
  `provider` und den Teststatus; Umgebungen können keine Repositories durchsuchen.
- **Eigentum.** Eine Umgebung ändert und löscht nur Workflows, die ausschließlich ihr zugewiesen sind (`scope:
environments` mit `agentIds == [its id]`, auch solche, die ein Benutzer so angelegt hat); alles andere antwortet mit `404`.
- **Ausstehend bis zur Freigabe.** Das Anlegen eines Workflows, das Ändern freigegebener Inhalte (Verbindung, Name,
  Beschreibung, Repository, Workflow, Standard-Ref, Standardeingaben, `agentTriggerEnabled`) oder das erneute Einschalten
  setzt ihn auf `pending`; Deaktivieren behält die Freigabe bei, ebenso Aktualisierungen, die unveränderte Werte erneut
  senden. `updatedBy` hält fest, wer ihn zuletzt geändert hat.

### Ausstehende Workflows

- Niemand kann Läufe starten (`409 This deployment workflow waits for approval by a workspace admin ...`), ihn
  synchronisieren oder Logs lesen; die Statusabfrage der Läufe und die Synchronisierung des Verlaufs überspringen ihn, und
  das Abbrechen seiner Läufe antwortet mit `409` (sein Repository kann sich seit der Erfassung der Läufe geändert haben).
  Laufdetails zeigen die gespeicherten Daten ohne Provider-Aufrufe.
- Umgebungen sehen ihre eigenen ausstehenden (und deaktivierten) Workflows in `agenstra_deployments_list_workflows` mit
  `approvalStatus`, nie ausstehende Workflows anderer Umgebungen; Läufe ausstehender Workflows können sie nicht lesen.
- Die Konsole zeigt ausstehende Workflows allen Workspace-Mitgliedern mit ihrem Zustand an.

### Freigeben

Workspace-Administratoren (`deployments:write` + Verwaltungszugriff auf den Workspace) geben einen ausstehenden Workflow frei:

- explizit: `POST workflows/:workflowId/approval` mit `{ "updatedAt": "<updatedAt of the reviewed summary>" }`.
  Die Prüfung läuft unter einer Zeilensperre; ein Workflow, der sich seit der geprüften Version geändert hat, antwortet mit
  `409` und wird nicht freigegeben. Das Freigeben eines bereits freigegebenen Workflows bewirkt nichts;
- implizit durch Speichern des vollständigen Editor-Formulars: ein `PUT`, das alle Inhaltsfelder enthält (`connectionId`,
  `name`, `description`, `repository`, `workflow`, `defaultRef`, `defaultInputs`, `scope`, `agentIds`,
  `agentTriggerEnabled`; `null` zählt als übermittelt). Teilaktualisierungen wie der Aktivierungsschalter geben nie frei.

Workflows, die Workspace-Benutzer anlegen, sind beim Anlegen freigegeben; Workflows, die schon vor dieser Funktion
existierten, wurden als freigegeben migriert.

### Läufe

| Feld                          | Bedeutung                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `status`                      | `queued`, `in_progress`, `completed` (über alle Provider hinweg vereinheitlicht)                                           |
| `conclusion`                  | Nach Abschluss: `success`, `failure`, `cancelled`, `skipped`, `timed_out`, `neutral`                                       |
| `triggeredBy`                 | `user` (Konsole / API, mit `triggeredByUserId`), `agent` (MCP, mit `agentId`), `external` (Provider)                       |
| `providerRunId`               | GitHub-Run-ID, GitLab-Pipeline-ID, Jenkins-Build-Nummer (`queue:{id}`, solange der Build noch in der Queue steht)          |
| `ref`, `sha`, `url`, `inputs` | Ref des Laufs, Commit, Link zum Lauf beim Provider, wirksame Eingaben (Standardwerte zusammengeführt mit Überschreibungen) |

- **Auslösen** ermittelt die Ref (`ref` des Auslösers → `defaultRef` des Workflows → Standard-Branch des Repositorys;
  `400`, wenn keine vorhanden ist), führt die Eingaben zusammen und ruft den Provider auf. Der Lauf wird sofort erfasst,
  live gesendet und im Audit protokolliert.
- **Verlauf**: `GET runs` listet Läufe nach Startzeit, die neuesten zuerst (`startedAt` bzw. bei noch nicht gestarteten
  Läufen der Zeitpunkt der Erfassung; vom Provider importierte Läufe werden nach ihrem Start beim Provider sortiert, nicht
  nach dem Zeitpunkt der Synchronisierung), `limit` Standard 25, maximal 100, mit Filtern für Workflow, Umgebung, Status
  und Freitextsuche; `{ items, total }`. Die Laufdetails listen die Jobs nach Startzeit, die neuesten zuerst (noch nicht
  gestartete Jobs zuletzt).
- **Synchronisieren**: `POST workflows/:workflowId/sync` importiert die letzten 20 Läufe des Providers als
  `external`-Läufe und aktualisiert die aktiven; der Scheduler macht das alle 5 Minuten für alle aktivierten Workflows.
  Ein Provider-Lauf, den Agenstra bereits erfasst hat, wird nie doppelt importiert; eine `external`-Kopie, die importiert
  wurde, bevor ein ausgelöster Lauf zugeordnet war, wird mit dem erfassten Lauf zusammengeführt.
- **Live**: Aktive Läufe werden alle 30 s über die Queue des Controllers abgefragt und zusätzlich aktualisiert, sobald ihre
  Details geöffnet werden. Jede Änderung sendet `deploymentRunUpsert`, aktualisiert die Felder des letzten Laufs am
  Workflow und sendet `deploymentWorkflowUpsert`.
- **Nicht zugeordnete Läufe**: Ein ausgelöster Lauf, den der Provider nie meldet (es ließ sich keine `providerRunId`
  zuordnen), wird nach **1 Stunde** als `completed` / `neutral` abgeschlossen, statt endlos abgefragt zu werden.
- **Abbrechen** erfordert einen aktiven Lauf, der bereits eine Provider-Run-ID hat (sonst `409 The run has not started on the provider yet;
try again shortly`; `409 Deployment run is not active` für abgeschlossene Läufe).
- **Logs** liefern das Ende des Laufs oder eines Jobs (`jobId`): höchstens 1.000.000 Bytes für Konsole / API und
  200.000 Bytes für Umgebungen, `truncated: true`, wenn gekürzt wurde.

### Verhalten der Provider

- **GitHub Actions**: Auslöser verwenden `workflow_dispatch` (`POST /repos/{repo}/actions/workflows/{workflow}/dispatches`
  mit `ref` und `inputs`). Der Workflow muss daher `on: workflow_dispatch` mit passenden Eingaben deklarieren. Auf
  github.com fordert der Request `return_run_details` an und erhält die ID des angelegten Laufs direkt zurück. Versionen
  von GitHub Enterprise Server ohne diese Option liefern keinen Lauf zurück: Agenstra sucht dann den ausgelösten Lauf
  (gleicher Workflow und gleiche Ref, nach dem Auslösen angelegt, keinem anderen Lauf zugeordnet) sofort einige Male und
  danach bei jeder Abfrage. Die Logs eines Laufs sind die aneinandergehängten Klartext-Logs der Jobs (GitHub bietet für
  ganze Läufe nur ZIP-Archive an). Abbrechen ruft `POST /actions/runs/{id}/cancel` auf.
- **GitLab CI**: Auslöser legen eine Pipeline an (`POST /projects/:id/pipeline` mit `ref` und den Eingaben als
  `env_var`-Variablen), die die Pipeline-ID zurückgibt. Pro Projekt gibt es eine Pipeline-Definition (`.gitlab-ci.yml`),
  deshalb haben Workflows kein Feld `workflow`. Die Logs eines Laufs hängen die Job-Traces aneinander; Abbrechen ruft
  `.../pipelines/:id/cancel` auf.
- **Jenkins**: Auslöser rufen `build` auf oder bei parametrisierten Jobs `buildWithParameters` (Eingaben als
  Formularparameter; Eingaben für Jobs ohne Parameter werden abgelehnt). Jenkins antwortet mit einem **Queue-Eintrag**,
  der als `providerRunId: queue:{id}` erfasst wird; die Abfrage ersetzt ihn durch die Build-Nummer, sobald der Eintrag
  ein Executable hat (und markiert den Lauf als abgebrochen, wenn der Queue-Eintrag abgebrochen wurde). Multibranch-
  Projekte führen den Branch-Job aus, den die Ref benennt (erforderlich). Abbrechen entfernt einen Eintrag aus der Queue
  (`/queue/cancelItem`) oder stoppt den Build (`/stop`). API-Tokens sind von CSRF-Crumbs ausgenommen, daher wird kein
  Crumb angefordert.
- Alle Provider-Requests haben einen Timeout von 30 s; Fehlermeldungen der Provider werden bereinigt und gekürzt, bevor
  sie die Konsole erreichen.

## Ablauf

```mermaid
sequenceDiagram
    participant U as Konsole / API
    participant O as OpenCode + agenstra MCP (Worker)
    participant M as Agent Manager
    participant C as Agent Controller
    participant Q as BullMQ (Valkey)
    participant P as CI/CD-Provider

    alt Konsole oder API
        U->>C: POST /clients/:clientId/deployments/workflows/:workflowId/trigger { ref, inputs, agentId? }
        C->>C: Workspace-Zugriff, Workflow aktiviert, Verbindung für den Workspace freigegeben
    else Umgebung (agentTriggerEnabled)
        O->>M: agenstra_deployments_trigger → POST /api/agent-context/deployments/workflows/:workflowId/trigger (Agent-Token)
        M->>C: agentDeploymentRequest { op: trigger, agentId } (Socket.IO-Ack, eine Verbindung, 60 s)
        C->>C: Workflow aktiviert, global oder dem Agent zugewiesen, agentTriggerEnabled
    end
    C->>C: Ref ermitteln, Standardeingaben zusammenführen
    C->>P: Dispatch (GitHub) / Pipeline anlegen (GitLab) / Build (Jenkins)
    P-->>C: Run-ID oder keine (GHES-Dispatch) / queue:{id} (Jenkins)
    C->>C: Zeile in deployment_runs speichern, Audit (deployment_run created), Index
    C-->>U: deploymentRunUpsert + deploymentWorkflowUpsert (Raum client:{clientId}), Webhook deployment_run.created
    loop alle DEPLOYMENT_RUN_POLL_INTERVAL_MS (30 s), solange aktiv
        Q->>C: deployment-run-poll.coordinator
        C->>P: Lauf abrufen (oder ausgelösten Lauf / Queue-Eintrag zuordnen)
        P-->>C: Status, Ergebnis, Jobs
        C-->>U: deploymentRunUpsert + deploymentWorkflowUpsert bei Änderung
    end
    C-->>U: Webhook deployment_run.completed (Ergebnis)
```

Läufe ohne Provider-Run-ID, die eine Stunde lang nicht zugeordnet werden können, werden als `completed` / `neutral` abgeschlossen.

## Einrichtung der Provider

### GitHub App (empfohlen)

1. Legen Sie eine GitHub App an (unter **Settings → Developer settings → GitHub Apps → New GitHub App** der Organisation
   oder des Benutzers). Weder Webhook noch Callback-URL sind nötig.
2. **Repository permissions**:
   - **Actions**: Read and write (Workflows und Läufe auflisten, Dispatch, Abbrechen, Job-Logs)
   - **Contents**: Read-only (Branches, Standard-Branch)
   - **Metadata**: Read-only (verpflichtend, Auflisten der Repositories)
3. Erzeugen Sie einen **Private Key** (PEM) und notieren Sie die **App ID**.
4. **Installieren** Sie die App in der Organisation oder im Konto und gewähren Sie ihr Zugriff auf die Repositories, die
   Sie deployen möchten. Die **Installation-ID** ist die Zahl am Ende der Installations-URL
   (`https://github.com/organizations/<org>/settings/installations/<id>` oder `https://github.com/settings/installations/<id>`).
5. Legen Sie unter **Verbindungen → CI/CD** eine Verbindung mit dem Provider GitHub, der Authentifizierung **GitHub App**,
   App ID, Installation-ID und dem Private Key (PEM, RSA) an. Setzen Sie für GitHub Enterprise Server die Basis-URL auf
   `https://<host>/api/v3`.

Der Controller signiert mit dem Private Key ein kurzlebiges RS256-JWT, tauscht es gegen ein Installation-Access-Token
(`POST /app/installations/{id}/access_tokens`) und hält das Token im Arbeitsspeicher, bis es etwa eine Minute vor dem
Ablauf steht (der Cache wird verworfen, wenn sich die Verbindung ändert). Repository-Auswahlen listen die Repositories
der Installation.

### GitHub Personal Access Token

Verwenden Sie ein **fine-grained** Token, das auf die zu deployenden Repositories beschränkt ist und dieselben
Repository-Berechtigungen hat (Actions read and write, Contents read, Metadata read). Ein klassisches Token braucht `repo`
und `workflow`. Legen Sie die Verbindung mit der Authentifizierung **Token** an. Repository-Auswahlen listen die
Repositories des Token-Benutzers (Besitzer, Mitwirkender, Mitglied der Organisation).

### GitLab Access Token

Legen Sie ein Personal, Group oder Project Access Token mit dem Scope **`api`** an (`read_api` kann keine Pipelines
anlegen oder abbrechen) und mit einer Rolle, die Pipelines auf den geschützten Refs ausführen darf, die Sie deployen
(mindestens Developer). Legen Sie die Verbindung mit dem Provider GitLab an; setzen Sie für selbst verwaltete Instanzen die
Basis-URL (`https://gitlab.example.com`, die API liegt unter `{base}/api/v4`). GitLab hat weder einen
App-Installations- noch einen Client-Credentials-Ablauf, daher ist `token` die einzige Variante.

### Jenkins-Benutzer + API-Token

Legen Sie einen Jenkins-Benutzer mit **Overall/Read**, **Job/Read**, **Job/Build** und **Job/Cancel** auf den zu
deployenden Jobs an (oder verwenden Sie einen vorhandenen) und erzeugen Sie in den **Security**-Einstellungen des
Benutzers ein **API-Token**. Legen Sie die Verbindung mit dem Provider Jenkins, der Jenkins-Basis-URL, dem Benutzernamen
und dem API-Token an (HTTP Basic). In Workflows ist `repository` der vollständige Job-Name (`folder/job`); bei
Multibranch-Projekten wählt die Ref den Branch-Job aus.

## Konsole

### `/connections/deployments` (Instanz-Administratoren)

Seite **CI/CD-Verbindungen**: Administrationsmenü der Seitenleiste **Verbindungen** (`/connections` leitet hierher
weiter), Reiter **CI/CD** neben **Atlassian** (`/connections/atlassian`).
Listet Verbindungen mit Provider, Authentifizierungsvariante, Workspace-Zugriff und letztem Testergebnis; hier legen Sie
sie an, bearbeiten, testen und löschen sie. Secrets sind nur schreibbar: Lassen Sie sie beim Bearbeiten leer, um die
gespeicherten zu behalten.

### `/pipelines/:clientId` (Workspace)

Seite **Pipelines**, Seitenleiste **Pipelines** (Play-Symbol `bi-play-circle`, Tooltip „CI/CD-Pipelines“, nach
**Aufgaben**) mit derselben Workspace-Auswahl wie bei Tickets und Aufgaben (`/pipelines` öffnet den aktiven Workspace).
Die Konsole nennt Deployment-Workflows **Pipelines** (API, Scopes und MCP-Tools behalten `deployments` / `workflow`);
**GitHub-Workflow** ist die GitHub-Actions-Workflow-Datei, die eine Pipeline auslöst. Die Seite zeigt die Pipelines des
Workspace mit ihrem letzten Lauf sowie den Verlauf der Läufe mit Live-Status, Jobs und Log-Enden. Mitglieder können
Pipelines ausführen (**Pipeline starten**, mit Überschreibung von Ref und Eingaben), abbrechen und synchronisieren;
Workspace-Administratoren legen Pipelines an (**Neue Pipeline**), bearbeiten, aktivieren / deaktivieren und löschen sie
und wählen dabei Verbindung, Repository, Branch und GitHub-Workflow beim Provider aus. Audit-Einträge heißen
**Pipeline** / **Pipeline-Lauf**; die Zustimmung in der Aufgaben- und Ticket-Automatisierung heißt **Erlaubte CI-Aktionen**
(**Pipeline-Läufe starten**, **Pipeline-Läufe abbrechen**). Die Query-Parameter `workflowId`, `runId` und `agentId`
(Umgebungsfilter) verlinken direkt in die Seite.

## REST-API (Controller)

Alle Routen liegen unterhalb von `/api`.

### Administrator-Verbindungen

| Methode  | Route                               | Zweck                                                                                                           |
| -------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/connections/deployments`          | Auflisten (`limit` Standard 10, `offset`, `search`, `provider`)                                                 |
| `GET`    | `/connections/deployments/:id`      | Eine Verbindung                                                                                                 |
| `POST`   | `/connections/deployments`          | Anlegen (`201`): `label`, `provider`, `baseUrl?`, `authType?`, Secrets, `workspaceAccess?`, `allowedClientIds?` |
| `PUT`    | `/connections/deployments/:id`      | Aktualisieren (alles optional, Provider unveränderlich, ausgelassene Secrets bleiben erhalten)                  |
| `DELETE` | `/connections/deployments/:id`      | Löschen (`204`; `409`, solange Workflows sie verwenden)                                                         |
| `POST`   | `/connections/deployments/:id/test` | Zugangsdaten testen und das Ergebnis speichern                                                                  |

Scope `connections:admin` plus Administratorrolle (oder Authentifizierung per API-Schlüssel).

### Workspace

Basis `/clients/:clientId/deployments`.

| Methode  | Route                                    | Zugriff        | Zweck                                                                                                |
| -------- | ---------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------- |
| `GET`    | `connections`                            | write + manage | Für den Workspace nutzbare Verbindungen (`id`, `label`, `provider`, Teststatus)                      |
| `GET`    | `connections/:connectionId/repositories` | write + manage | Repositories des Providers (`search`)                                                                |
| `GET`    | `connections/:connectionId/branches`     | write + manage | Branches (`repository`)                                                                              |
| `GET`    | `connections/:connectionId/workflows`    | write + manage | Workflows des Providers (`repository`)                                                               |
| `GET`    | `workflows`                              | read + member  | Auflisten (`agentId`, `approvalStatus` = `pending` / `approved`, `search`, `limit`, `offset`)        |
| `GET`    | `workflows/:workflowId`                  | read + member  | Ein Workflow                                                                                         |
| `POST`   | `workflows`                              | write + manage | Anlegen (`201`)                                                                                      |
| `PUT`    | `workflows/:workflowId`                  | write + manage | Aktualisieren (alles optional; der vollständige Editor-Inhalt gibt einen ausstehenden Workflow frei) |
| `POST`   | `workflows/:workflowId/approval`         | write + manage | Ausstehenden Workflow freigeben: `{ updatedAt }` der geprüften Version (`409` bei Änderung)          |
| `DELETE` | `workflows/:workflowId`                  | write + manage | Mit seinen Läufen löschen (`204`)                                                                    |
| `POST`   | `workflows/:workflowId/trigger`          | write + member | Auslösen (`201`): `{ ref?, inputs?, agentId? }` → Lauf                                               |
| `POST`   | `workflows/:workflowId/sync`             | write + member | Provider-Läufe importieren / aktualisieren → `{ synced }`                                            |
| `GET`    | `runs`                                   | read + member  | Verlauf (`workflowId`, `agentId`, `status`, `search`, `limit`, `offset`) → `{ items, total }`        |
| `GET`    | `runs/:runId`                            | read + member  | Lauf mit Jobs (aktive Läufe werden zuerst aktualisiert)                                              |
| `GET`    | `runs/:runId/logs`                       | read + member  | Log-Ende des Laufs oder eines Jobs (`jobId`)                                                         |
| `POST`   | `runs/:runId/cancel`                     | write + member | Aktiven Lauf abbrechen                                                                               |

`read` / `write` = `deployments:read` / `deployments:write` für PATs; `member` = Zugriff auf den Workspace; `manage` =
Verwaltungszugriff auf den Workspace. Schemas: `spec/openapi.yaml` der Controller-Bibliothek und der gemeinsame Vertrag
`deployment-platform.ts` (`@forepath/agenstra/shared/util-opencode-config`).

## Agent-Tools

| Tool                                    | Zweck                                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `agenstra_deployments_list_workflows`   | Aktivierte Workflows, die der Umgebung zur Verfügung stehen (mit `agentTriggerEnabled`)           |
| `agenstra_deployments_get_workflow`     | Einer dieser Workflows (oder ein eigener Vorschlag) mit Refs und definierten Eingaben             |
| `agenstra_deployments_sync`             | Die letzten Läufe eines nutzbaren Workflows vom Provider importieren (30 s Drosselung, sonst 409) |
| `agenstra_deployments_list_runs`        | Läufe dieser Workflows, die neuesten zuerst (`workflowId`, `limit` Standard 25, ≤ 100)            |
| `agenstra_deployments_get_run`          | Ein Lauf mit seinen Jobs (aktive Läufe werden beim Provider aktualisiert)                         |
| `agenstra_deployments_get_run_logs`     | Log-Ende eines Laufs oder eines Jobs (≤ 200.000 Bytes)                                            |
| `agenstra_deployments_trigger`          | Einen Lauf starten (`workflowId`, `ref?`, `inputs?`); erfordert `agentTriggerEnabled`             |
| `agenstra_deployments_cancel_run`       | Einen aktiven Lauf abbrechen; erfordert `agentTriggerEnabled`                                     |
| `agenstra_deployments_action_status`    | Entscheidung über ein Auslösen / Abbrechen, das in einem sichtbaren Chat auf den Benutzer wartet  |
| `agenstra_deployments_list_connections` | Für den Workspace nutzbare Verbindungen (`id`, `label`, `provider`, Teststatus)                   |
| `agenstra_deployments_create_workflow`  | Einen Workflow für die Umgebung selbst vorschlagen (ausstehend bis zur Freigabe)                  |
| `agenstra_deployments_update_workflow`  | Einen eigenen Workflow ändern (Inhaltsänderungen / erneutes Aktivieren: wieder ausstehend)        |
| `agenstra_deployments_delete_workflow`  | Einen eigenen Workflow mit seinen Läufen löschen                                                  |

Der MCP-Server ruft den Manager auf (`/api/agent-context/deployments/*`, Agent-Token), der jeden Aufruf als
`agentDeploymentRequest` (Socket.IO-Ack) an den Controller weiterleitet. Lesezugriffe versuchen jede Controller-Verbindung
des Agents; Auslösen, Abbrechen und Synchronisieren gehen an eine einzige Verbindung, damit eine langsame Antwort nie einen
Lauf (oder eine Provider-Synchronisierung) doppelt startet. Schreibgeschützte Plan-Sitzungen im Chat
erhalten diese Tools nie. Details: [Agent Context MCP – Deployments](../ai-agents/context-mcp.md#deployments).

## Sicherheit

- **Verbindungen nur für Administratoren.** `/connections/**` erfordert die Administratorrolle (im Code geprüft,
  API-Schlüssel erlaubt) und für PATs `connections:admin`. Workspace-Administratoren sehen von einer Verbindung nur ID,
  Bezeichnung, Provider und Teststatus.
- **Zugangsdaten bleiben auf dem Controller.** Sie werden im Ruhezustand verschlüsselt (`ENCRYPTION_KEY`), sind in der
  API nur schreibbar und werden nie geloggt, indexiert, an Manager oder Worker gesendet oder in Fehlermeldungen
  aufgenommen; GitHub-Installation-Tokens existieren nur im Arbeitsspeicher des Controllers.
- **Workspace-Isolation.** Jede Abfrage von Workflows und Läufen ist auf `clientId` beschränkt (IDs anderer Workspaces
  antworten mit `404`). Eine Verbindung ist nur mit `workspaceAccess: all` oder mit dem Workspace in `allowedClientIds`
  nutzbar; das wird bei jedem Provider-Aufruf geprüft. `agentIds` / `agentId` müssen Umgebungen des Workspace sein.
- **Befugnisse der Umgebung auf dem Controller.** `clientId` ist der Workspace, der an die Manager-Verbindung gebunden
  ist, und `agentId` der Agent, den der Manager authentifiziert hat. Der Controller stellt nur aktivierte, freigegebene
  Workflows bereit, die global oder diesem Agent zugewiesen sind, samt ihren Läufen (plus seine eigenen ausstehenden
  Workflows), und erlaubt Auslösen / Abbrechen nur mit `agentTriggerEnabled` und einer erlaubten Aktionsquelle. Andere
  Workflows sind von nicht vorhandenen nicht zu unterscheiden. Eine Umgebung kann nie den Scope eines Workflows
  erweitern, andere Umgebungen zuweisen, Verbindungen verwenden, die der Workspace nicht nutzen darf, oder etwas
  Ausstehendes starten. `agentDeploymentRequest` wird nur auf Manager-Verbindungen beantwortet und nie an Browser
  weitergeleitet.
- **Grenzen für Eingaben.** IDs werden als UUIDv4 validiert, alle Strings sind begrenzt (`DEPLOYMENT_LIMITS`: Ref ≤ 255,
  Repository und Workflow ≤ 512, ≤ 25 Eingaben mit Schlüsseln ≤ 100 und Werten ≤ 1.000 Zeichen, Tokens ≤ 8 KiB, Private
  Keys ≤ 16 KiB), Pfadsegmente für Provider werden kodiert, und Basis-URLs müssen einfache `http(s)`-URLs sein.

## Audit, Suche, Webhooks und Live-Updates

### Audit

Entitäts-Events auf der Audit-Seite (`/statistics/entity-events`, nach Workspace gefiltert):

- `deployment_workflow`: angelegt, aktualisiert, gelöscht, durch einen Benutzer oder durch eine Umgebung, die ihre
  eigenen Workflows verwaltet (kein Benutzer; Metadaten `agentId`, `actor: agent`). Freigaben werden als `updated` mit
  `action: approved` und dem freigebenden Benutzer erfasst.
- `deployment_run`: angelegt (von einem Benutzer oder einer Umgebung ausgelöst), aktualisiert (abgebrochen). Akteur ist
  der Benutzer, sofern vorhanden; Läufe einer Umgebung verweisen zusätzlich auf die Umgebung.

Verbindungen sind Instanzkonfiguration und werden nicht als Entitäts-Events eines Workspace erfasst.

### Suche

Die OpenSearch-Entitätstypen `deployment-connections` (instanzweit, Administratorliste), `deployment-workflows` und
`deployment-runs` (pro Workspace) bedienen die `search`-Parameter der Listen-Endpunkte, mit `ILIKE` als Rückfallebene,
wenn OpenSearch nicht verfügbar ist. Secrets, Standardeingaben, Eingaben von Läufen und Logs werden nie indexiert. Siehe
[Suchindizes](./search-indexes.md).

### Webhooks

`deployment_workflow.created`, `deployment_workflow.updated`, `deployment_workflow.deleted`,
`deployment_run.created` (über Agenstra ausgelöst) und `deployment_run.completed` (ein verfolgter Lauf hat `completed`
erreicht). Siehe [Webhooks](./webhooks.md#deployments).

### Live-Updates

Im Namespace `socket/clients`, Raum `client:{clientId}` (Beitritt mit `setClient`; Maschinen-Tokens brauchen
`deployments:read`):

| Event                       | Payload                     |
| --------------------------- | --------------------------- |
| `deploymentWorkflowUpsert`  | `DeploymentWorkflowSummary` |
| `deploymentWorkflowRemoved` | `{ clientId, workflowId }`  |
| `deploymentRunUpsert`       | `DeploymentRunSummary`      |

## Konfiguration

| Variable                                | Beschreibung                                                                                                                                                                            | Standard |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `DEPLOYMENT_RUN_POLL_INTERVAL_MS`       | Intervall von `deployment-run-poll.coordinator` (aktive Läufe; `0` deaktiviert)                                                                                                         | `30000`  |
| `DEPLOYMENT_RUN_POLL_BATCH`             | Aktive Läufe pro Abfrage und aktivierte Workflows pro Verlaufssynchronisierung                                                                                                          | `50`     |
| `DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS`   | Intervall von `deployment-history-sync.coordinator` (`external`-Läufe; `0` deaktiviert)                                                                                                 | `300000` |
| `DEPLOYMENT_REALTIME_RELAY_INTERVAL_MS` | API-Prozess: Intervall, in dem Änderungen an Läufen / Workflows aus dem Queue-Worker (Abfrage, Verlaufssynchronisierung) an die Konsolen-Sockets weitergegeben werden (`0` deaktiviert) | `5000`   |
| `ENCRYPTION_KEY`                        | Base64-kodierter 32-Byte-Schlüssel für verschlüsselte Spalten, einschließlich der Zugangsdaten von Verbindungen                                                                         | keiner   |

Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#workspace-deployments) und
[Hintergrund-Jobs](../deployment/background-jobs.md).

## Weiterführende Dokumentation

- **[Agent Context MCP](../ai-agents/context-mcp.md#deployments)** Tools `agenstra_deployments_*`
- **[Atlassian-Verbindungen](./atlassian-import.md)** Der andere Typ von Administrator-Verbindungen
- **[Authentifizierung](./authentication.md)** PAT-Scopes
- **[Webhooks](./webhooks.md)** Payloads der Events
- **[Backend Agent Controller](../applications/backend-agent-controller.md)** Endpunkte des Controllers
