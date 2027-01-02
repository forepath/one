<!-- nav: Hintergrund-Jobs -->

# Hintergrund-Jobs (BullMQ)

Hintergrundarbeiten des **Backend Agent Controllers** laufen über **Valkey + BullMQ** statt über prozessinterne `setInterval`-Schleifen im API-Container.

## Architektur

| Rolle                                     | `QUEUE_ROLE` | HTTP-API | Registriert wiederkehrende Koordinatoren | Verarbeitet Einzel-Jobs |
| ----------------------------------------- | ------------ | -------- | ---------------------------------------- | ----------------------- |
| API (Standard im API-Service von Compose) | `api`        | Ja       | Nein                                     | Nein                    |
| Scheduler                                 | `scheduler`  | Nein     | Ja                                       | Nein                    |
| Worker                                    | `worker`     | Nein     | Nein                                     | Ja                      |
| Lokal, alles in einem                     | `all`        | Ja       | Ja                                       | Ja                      |

Jeder Backend-Stack hat in Docker Compose einen eigenen **Valkey**-Service. Worker und Scheduler verwenden **dieselben Umgebungsvariablen** wie die API (Datenbank, Token, Scheduler-Intervalle usw.). **Datenbankmigrationen** laufen nur in Containern mit `QUEUE_ROLE=api` oder `QUEUE_ROLE=all` (schnellerer Start von Worker/Scheduler, keine parallel laufenden Migrationen).

### Startreihenfolge

1. Starten Sie **Valkey** und **Postgres** (und weitere Abhängigkeiten).
2. Starten Sie den **API**-Container (`QUEUE_ROLE=api`) und warten Sie, bis er als healthy gilt, damit die Migrationen gelaufen sind.
3. Starten Sie die Container für **Scheduler** und **Worker** (mit den mitgelieferten Compose-Dateien erzwingt Docker Compose dies über `depends_on` mit `service_healthy` auf den API-Service).

Worker und Scheduler setzen voraus, dass die API die Schemamigrationen bereits angewendet hat. Starten Sie in einer neuen Umgebung Worker vor der API, kann es bis zum Abschluss der Migrationen zu Abfragefehlern kommen.

## Jobs

Jeder Job hat eine eigene Datei, die Queue, Zeitplan, Zeitlimit und Versuche nennt:

- Jobs: `libs/domains/agenstra/backend/feature-agent-controller/src/lib/jobs/*.job.ts`, aufgelistet in `controller-jobs.ts`
- Jobs von Bereichen: `src/jobs/*.job.ts` in der Bibliothek des Bereichs, aufgelistet in dessen `*.area.ts`. Die Prüfung der Isolationsstufen liegt in `libs/domains/agenstra/areas/workspaces/controller`
- Queues: `libs/domains/agenstra/backend/feature-agent-controller/src/lib/queue/controller-queues.ts`

### Queues

Arbeiten, die sich nicht gegenseitig aufhalten dürfen, haben eigene Queues. Jeder Worker bedient alle, jede mit ihrer eigenen Anzahl gleichzeitiger Jobs:

| Queue            | Gleichzeitige Jobs je Worker | Arbeit                                                                                                |
| ---------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| `schedule`       | 3                            | Alle Koordinatoren, damit kein langsamer Job einen Zeitplan aufhält                                   |
| `emails`         | 5                            | E-Mails                                                                                               |
| `webhooks`       | 10                           | Webhook-Zustellungen                                                                                  |
| `agent-runs`     | 10                           | Agent-Aufgaben und autonome Tickets                                                                   |
| `agent-handoffs` | 5                            | Übergaben zwischen Agents. Eigene Queue, weil ein Lauf auf die Antwort seiner Übergabe wartet         |
| `workspaces`     | 10                           | Alles, was mit den Agent Managern spricht: Konfiguration, Layer-Dateien, Egress-Ereignisse, Isolation |
| `deployments`    | 3                            | Deployment-Läufe der CI/CD-Provider                                                                   |
| `knowledge`      | 3                            | Kontextimporte, Embeddings, Workspace-Graph                                                           |
| `maintenance`    | 2                            | Aufräumen, Suchindizes, Listen der Provider und MCP-Server, Update-Prüfung                            |
| `contributors`   | 5                            | Jobs von Add-ons                                                                                      |

- **Mehr oder weniger gleichzeitige Jobs:** `QUEUE_WORKER_CONCURRENCY_<QUEUE>`, in Großbuchstaben und mit `_` statt `-`, z. B. `QUEUE_WORKER_CONCURRENCY_AGENT_RUNS=20`. Ohne diese Variable gilt der Wert aus der Tabelle.
- **Ein Worker nur für bestimmte Queues:** `QUEUE_WORKER_QUEUES=agent-runs,agent-handoffs`. Zusammen müssen Ihre Worker alle Queues abdecken. Ein unbekannter Name verhindert den Start.
- **Datenbankverbindungen:** Alle Jobs eines Prozesses teilen sich `DB_POOL_SIZE` Verbindungen (Standard 20). Erhöhen Sie den Wert mit der Anzahl gleichzeitiger Jobs und halten Sie die Summe aller Prozesse unter `max_connections` von PostgreSQL.
- **Zeitlimit:** Jeder Job hat eines. Ein Job, der es überschreitet, wird abgebrochen und zählt als fehlgeschlagener Versuch.
- **Gestoppter Worker:** Ein Job, der gerade lief, wird von einem anderen Worker fortgesetzt, sobald seine Sperre abgelaufen ist.

### Update von einer älteren Version

Ältere Versionen nutzten nur die Queue `agent-controller`. Jobs, die dort nach dem Update noch warten, werden verarbeitet, auch verzögerte Jobs und Wiederholungen. Ihre Zeitpläne werden beim ersten Start des Schedulers in die neuen Queues übernommen. Stoppen Sie alle Worker und Scheduler der alten Version, bevor Sie die neue starten.

### Liste der Jobs

Koordinatoren verteilen die Arbeit auf **Einzel-Jobs** (ein Ticket, eine Importkonfiguration usw.). Die `jobId`-Werte von BullMQ verhindern doppelte aktive Arbeit für dieselbe Entity. Eigene Job-IDs verwenden `.` als Trennzeichen und nur erlaubte Zeichen (alphanumerisch, `.`, `-`, `_`, `~`), z. B. `coordinator.egress-events-ingest`. Doppelpunkte und Schrägstriche sind nicht zulässig.

Jobs für die Zustellung von Benachrichtigungen:

- `webhook-deliver`: Zustellung ausgehender Webhooks über HTTPS
- `email-deliver`: transaktionale Identity-E-Mails (Handlebars + nodemailer)

Siehe [E-Mail-Benachrichtigungen](../features/email-notifications.md).

Weitere Jobs:

- `update-check`: täglicher Abruf der GitHub Releases + Aktualisierung des Zustands in Valkey (`UPDATE_CHECK_CRON`, Zeitzone `UPDATE_CHECK_TIMEZONE`)
- `search-reindex.coordinator` / `search-reindex.unit` / `search-index-sync.unit`: Nachbefüllen der OpenSearch-Indizes und Wiederholungen der Live-Synchronisierung (`SEARCH_REINDEX_INTERVAL`, Standard 15m). Siehe [Suchindizes](../features/search-indexes.md).
- `opencode-providers.refresh`: ruft `api.json` von [models.dev](https://models.dev/) ab (Provider + Modelle) und übernimmt die Daten per Upsert in `opencode_providers` (`OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS`, Standard 24h). Beim ersten Start mit leerer Tabelle oder wenn alle Zeilen leere `models` haben, wird ein einmaliger Bootstrap-Job eingereiht. Siehe [Agent-Konfiguration](../features/agent-configuration.md).
- `opencode-mcp-servers.refresh`: durchläuft alle Cursor-Seiten von `GET /v0.1/servers?version=latest` der [offiziellen MCP Registry](https://registry.modelcontextprotocol.io/docs) und übernimmt die Daten per Upsert in `opencode_mcp_servers` (`OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS`, Standard 24h). Beim ersten Start mit leerer Tabelle wird ein einmaliger Bootstrap-Job eingereiht. Siehe [Agent-Konfiguration](../features/agent-configuration.md).
- `opencode-config-sync.coordinator` / `.unit`: wiederholt dauerhaft gespeicherte Ziele der Synchronisierung der wirksamen OpenCode-Konfiguration pro Agent (`pending`/`failed`). Intervall `OPENCODE_CONFIG_SYNC_INTERVAL_MS` (Standard 30s), Batch `OPENCODE_CONFIG_SYNC_BATCH_SIZE`.
- `opencode-layer-files-sync.coordinator` / `.unit`: wiederholt Ziele für das Schreiben von Layer-Dateien (`pending`/`failed`). Intervall `OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS` (Standard 30s), Batch `OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE`.
- `egress-events-ingest.coordinator` / `.unit`: holt aggregierte Entscheidungen des Egress-Guards vom Agent Manager jedes Workspaces (`GET /api/egress/events`) in `statistics_egress_events` und veröffentlicht `egress.*`-Benachrichtigungen. Intervall `EGRESS_EVENTS_INGEST_INTERVAL_MS` (Standard 30s; `0` deaktiviert), Batch `EGRESS_EVENTS_INGEST_BATCH_SIZE` (Standard 10). Siehe [Egress-Filterung](../features/egress-filtering.md).
- `isolation-capabilities.coordinator` / `.unit`: aktualisiert die Container-Isolationsfähigkeiten des Agent Managers jedes Workspaces (`GET /api/isolation`), aktualisiert `client_isolation_snapshots` und veröffentlicht `isolation.*`-Benachrichtigungen zu Zustandswechseln. Workspaces mit dem ältesten Snapshot kommen zuerst. Intervall `ISOLATION_CAPABILITIES_INTERVAL_MS` (Standard 15m; `0` deaktiviert), Batch `ISOLATION_CAPABILITIES_BATCH_SIZE` (Standard 25). Siehe [Container-Isolationsstufen](../features/container-isolation.md).
- `deployment-run-poll.coordinator`: aktualisiert aktive Deployment-Läufe der Workspaces bei ihrem CI/CD-Provider (die am längsten nicht aktualisierten zuerst), ordnet ausgelöste GitHub-Läufe und Jenkins-Queue-Einträge den Lauf-IDs des Providers zu, sendet `deploymentRunUpsert` / `deploymentWorkflowUpsert` und veröffentlicht `deployment_run.completed`. Intervall `DEPLOYMENT_RUN_POLL_INTERVAL_MS` (Standard 30s; `0` deaktiviert), Batch `DEPLOYMENT_RUN_POLL_BATCH` (Standard 50).
- `deployment-history-sync.coordinator`: importiert kürzlich beim Provider gestartete Läufe als `external`-Läufe aktivierter Deployment-Workflows (Round Robin, `DEPLOYMENT_RUN_POLL_BATCH` Workflows pro Durchlauf). Intervall `DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS` (Standard 5m; `0` deaktiviert).

Siehe [Anwendungsupdates](../features/application-updates.md).

## Valkey (oder Redis) und Umgebungsvariablen der Queue

Die mitgelieferten Compose-Stacks betreiben **[Valkey](https://valkey.io)**, den quelloffenen, Redis-kompatiblen In-Memory-Speicher. Valkey und Redis (7.2+) sind hier austauschbar. Sie konfigurieren die Verbindung mit den `VALKEY_*`-Variablen oder den älteren `REDIS_*`-Namen. Sind beide gesetzt, gilt die Familie, die zu `CACHE_CLIENT` passt (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`), die andere dient als Fallback.

| Variable                           | Zweck                                                                                                                         | Standard (lokal)                                  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `VALKEY_HOST`                      | Hostname von Valkey                                                                                                           | `localhost` / Compose-Service `valkey`            |
| `VALKEY_PORT`                      | Port von Valkey                                                                                                               | `6379`                                            |
| `VALKEY_PASSWORD`                  | Optionales Passwort                                                                                                           | leer                                              |
| `VALKEY_DB`                        | Datenbankindex von Valkey                                                                                                     | `0`                                               |
| `VALKEY_KEY_PREFIX`                | Namespace der Schlüssel                                                                                                       | `agenstra-controller`                             |
| `CACHE_CLIENT`                     | Client-Bibliothek für alle Valkey-Verbindungen (BullMQ-Queues, Caches, Update-Zustand): `glide` (Valkey GLIDE) oder `ioredis` | `glide`                                           |
| `QUEUE_ROLE`                       | `api`, `scheduler`, `worker` oder `all`                                                                                       | `all` (lokal), `api` im API-Container             |
| `QUEUE_WORKER_CONCURRENCY`         | Gleichzeitige Jobs einer Queue ohne eigenen Wert                                                                              | `5`                                               |
| `QUEUE_WORKER_CONCURRENCY_<QUEUE>` | Gleichzeitige Jobs einer Queue, siehe [Queues](#queues)                                                                       | siehe Tabelle der Queues                          |
| `QUEUE_WORKER_QUEUES`              | Queues, die dieser Worker bedient, durch Kommas getrennt                                                                      | leer (alle)                                       |
| `QUEUE_HISTORY_CLEANUP_INTERVAL`   | Wie oft beendete Jobs nach Ablauf ihrer Zeit gelöscht werden                                                                  | `1h`                                              |
| `DB_POOL_SIZE`                     | Datenbankverbindungen je Prozess                                                                                              | `20`                                              |
| `QUEUE_BULL_BOARD_ENABLED`         | Bull-Board-Oberfläche nur in der API / bei `all` einbinden                                                                    | `false`                                           |
| `QUEUE_BULL_BOARD_PATH`            | Route von Bull Board                                                                                                          | `/admin/queues`                                   |
| `QUEUE_BULL_BOARD_USERNAME`        | Benutzername für HTTP Basic                                                                                                   | `admin`                                           |
| `QUEUE_BULL_BOARD_PASSWORD`        | Passwort für HTTP Basic (Pflicht)                                                                                             | leer; erforderlich, wenn Bull Board aktiviert ist |

Die bestehenden Variablen `*_SCHEDULER_INTERVAL*` steuern jetzt die **Wiederholungsintervalle der Koordinatoren** (in Millisekunden).

## Docker Compose

Jede Backend-Datei `docker-compose.yaml` definiert:

- `valkey`
- `backend-agent-controller` (API, `QUEUE_ROLE=api`)
- `backend-agent-controller-scheduler` (`QUEUE_ROLE=scheduler`)
- `backend-agent-controller-worker` (`QUEUE_ROLE=worker`)

## Bull Board

Den Zustand von Warteschlangen, Zeitplänen und Diensten finden Administratoren in der Konsole auf der Seite [Warteschlangen](../features/queues.md). Bull Board ist die zusätzliche technische Ansicht.

Bull Board ist standardmäßig ausgeschaltet. Wenn Sie es im API-Container aktivieren (`QUEUE_BULL_BOARD_ENABLED=true`, zusammen mit einem Passwort), wird es unter **`QUEUE_BULL_BOARD_PATH`** (Standard **`/admin/queues`**) auf dem API-Port ausgeliefert (Controller **3100**). Dieser Pfad ist vom globalen Nest-Präfix `/api` ausgenommen; verwenden Sie also `http://localhost:3100/admin/queues`, nicht `/api/admin/queues`.

Bull Board verwendet **HTTP-Basic-Authentifizierung** (`QUEUE_BULL_BOARD_USERNAME` / `QUEUE_BULL_BOARD_PASSWORD`). In der Produktion schlägt der Start fehl, wenn das Board ohne Passwort aktiviert ist.

Beendete Jobs bleiben eine Weile sichtbar: abgeschlossene Jobs **48 Stunden**, fehlgeschlagene **14 Tage** (abgeschlossene E-Mails 1 Stunde, fehlgeschlagene 1 Tag, weil sie personenbezogene Daten enthalten). Danach löscht sie der Job `queue-history-cleanup`, standardmäßig jede Stunde (`QUEUE_HISTORY_CLEANUP_INTERVAL`). Die **letzten drei Läufe** jedes Zeitplans bleiben immer erhalten.

Einzel-Jobs verwenden eine **stabile jobId** als Sperre für laufende Arbeit: Solange ein Job mit dieser ID wartet oder aktiv ist, wird kein weiterer eingereiht. Vor dem Hinzufügen entfernt `enqueueUnitJob` einen abgeschlossenen oder fehlgeschlagenen Datensatz mit derselben ID und reiht den nächsten Lauf ein. BullMQ 5 behandelt ein zweites Hinzufügen mit dieser ID als erfolgreichen No-op; andernfalls blieben die Koordinatoren hinter der Aufbewahrung in Bull Board hängen.

Routen von Bull Board umgehen die **Origin-Erlaubnisliste** der API, den **HybridAuthGuard** und die **OIDC-Guards** (bei `AUTHENTICATION_METHOD=oidc`), damit Aktionen im Dashboard (Retry, Löschen, Aufräumen) nicht mit `403 Forbidden` blockiert werden, wenn die Oberfläche `Origin`-Header des Browsers oder `Authorization: Basic` statt des API-Schlüssels oder OIDC-Tokens sendet.

Worker- und Scheduler-Container stellen Bull Board nie bereit, weil sie keinen HTTP-Server haben.

## Weiterführende Dokumentation

- [Umgebungskonfiguration](./environment-configuration.md) Variablen für Queue und Valkey
- [Lokale Entwicklung](./local-development.md) Lokale Einrichtung von API, Worker und Scheduler
- [Docker-Bereitstellung](./docker-deployment.md) Compose-Services für die Queue-Rollen
