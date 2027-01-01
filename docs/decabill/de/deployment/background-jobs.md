<!-- nav: Hintergrund-Jobs -->

# Hintergrund-Jobs (BullMQ)

Die Hintergrundarbeit des **Backend Billing Managers** läuft über **Valkey + BullMQ** statt über `setInterval`-Schleifen im Prozess des API-Containers.

## Architektur

| Rolle                                    | `QUEUE_ROLE` | HTTP-API | Registriert wiederkehrende Koordinatoren | Verarbeitet Einzel-Jobs |
| ---------------------------------------- | ------------ | -------- | ---------------------------------------- | ----------------------- |
| API (Standard im API-Dienst von Compose) | `api`        | Ja       | Nein                                     | Nein                    |
| Scheduler                                | `scheduler`  | Nein     | Ja                                       | Nein                    |
| Worker                                   | `worker`     | Nein     | Nein                                     | Ja                      |
| Lokal, alles in einem Prozess            | `all`        | Ja       | Ja                                       | Ja                      |

Der Abrechnungs-Stack hat in Docker Compose einen eigenen **Valkey**-Dienst. Worker und Scheduler verwenden **dieselben Umgebungsvariablen** wie die API (Datenbank, Stripe, Scheduler-Intervalle, Tokens für die Bereitstellung usw.). **Datenbankmigrationen** laufen nur in Containern mit `QUEUE_ROLE=api` oder `QUEUE_ROLE=all`.

### Startreihenfolge

1. Starten Sie **Valkey** und **Postgres** (sowie Mailhog oder den SMTP-Server der Produktion).
2. Starten Sie den **API**-Container (`QUEUE_ROLE=api`) und warten Sie, bis er als healthy gilt, damit die Migrationen gelaufen sind.
3. Starten Sie die Container für **scheduler** und **worker** (in der mitgelieferten Compose-Datei per `depends_on` mit `service_healthy` auf den API-Dienst).

Worker und Scheduler setzen voraus, dass die API die Schemamigrationen bereits angewendet hat. Starten Worker in einer frischen Umgebung vor der API, kann es zu Abfragefehlern kommen, bis die Migrationen abgeschlossen sind.

## Job-Registry

Die Registrierung der Jobs (Queue-Namen, Wiederholungsintervalle, Job-Namen) befindet sich in:

`apps/decabill/backend-billing-manager/src/queue/job-registry.ts`

### Queue

- **Queue-Name:** `billing` (`BILLING_QUEUE_NAME`)
- **Add-on-Jobs:** `billing-contributors` (`CONTRIBUTOR_COLLECT_QUEUE_NAME`), mit eigenem Worker und fester Parallelität von 10. Jedes Add-on hat pro Mandant einen eigenen Einzel-Job: Seine Jobs laufen nacheinander, verschiedene Add-ons laufen parallel. Ein Add-on, das auf einen nicht antwortenden Server wartet, hält weder die anderen Add-ons noch die Abrechnung auf.
- **Alarmmeldungen:** `billing-alerts` (`ALERT_DELIVERY_QUEUE_NAME`), mit eigenem Worker und fester Parallelität von 5, weil die Empfänger Kunden gehören und langsam antworten können. Höchstens zwei Anfragen eines Kunden laufen gleichzeitig.

### Koordinator-Jobs (wiederkehrend)

Vom Scheduler aus `getBillingRepeatableJobs()` registriert:

| Name des Koordinator-Jobs                 | Umgebungsvariable für das Intervall             | Standardintervall       |
| ----------------------------------------- | ----------------------------------------------- | ----------------------- |
| `subscription-billing.coordinator`        | `BILLING_SCHEDULER_INTERVAL`                    | 60 s                    |
| `subscription-expiration.coordinator`     | `EXPIRATION_SCHEDULER_INTERVAL`                 | 60 s                    |
| `subscription-withdrawal.coordinator`     | `WITHDRAWAL_SCHEDULER_INTERVAL`                 | 60 s                    |
| `subscription-instant-cancel.coordinator` | `INSTANT_CANCEL_SCHEDULER_INTERVAL`             | 60 s                    |
| `subscription-provisioning.coordinator`   | `PROVISIONING_SCHEDULER_INTERVAL`               | 30 s                    |
| `subscription-config-change.coordinator`  | `CONFIG_CHANGE_SCHEDULER_INTERVAL`              | 30 s                    |
| `script-payload-cleanup.coordinator`      | `SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL`     | 5 min                   |
| `node-agent-maintenance.coordinator`      | `NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL`     | 1 min                   |
| `server-teardown-retry.coordinator`       | `SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL`      | 60 s                    |
| `invoice-overdue.coordinator`             | `INVOICE_OVERDUE_SCHEDULER_INTERVAL`            | 24 h                    |
| `dunning.coordinator`                     | `DUNNING_SCHEDULER_INTERVAL`                    | 1 h                     |
| `invoice-auto-payment.coordinator`        | `INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL`       | 60 s                    |
| `open-position-invoice.coordinator`       | `OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL`      | 24 h                    |
| `renewal-reminder.coordinator`            | `REMINDER_SCHEDULER_INTERVAL`                   | 1 h                     |
| `subscription-item-update.coordinator`    | `SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL`        | 24 h                    |
| `backorder-retry.coordinator`             | `BACKORDER_RETRY_INTERVAL_MS`                   | 60 s                    |
| `spooler.coordinator`                     | `SPOOLER_COORDINATOR_INTERVAL`                  | 60 s                    |
| `document-reminders.coordinator`          | `DOCUMENT_REMINDERS_SCHEDULER_INTERVAL`         | 1 h                     |
| `document-expiration.coordinator`         | `DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL`        | 15 min                  |
| `document-completion.coordinator`         | `DOCUMENT_COMPLETION_RETRY_INTERVAL`            | 5 min                   |
| `datev-export.coordinator`                | `BILLING_DATEV_EXPORT_CRON` (Cron)              | am 1. des Monats        |
| `price-recalc.coordinator`                | `BILLING_PRICE_RECALC_CRON` (Cron)              | täglich 00:00           |
| `update-check`                            | `UPDATE_CHECK_CRON` (Cron)                      | täglich 00:00           |
| `search-reindex.coordinator`              | `SEARCH_REINDEX_INTERVAL`                       | 15 min                  |
| `accounting-catch-up.coordinator`         | `BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS`       | 15 min                  |
| `accounting-fx-rates.coordinator`         | `BILLING_ACCOUNTING_FX_CRON` (Cron)             | werktags 16:30          |
| `accounting-processor-sync.coordinator`   | `BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON` (Cron) | stündlich zur Minute 15 |
| `cost-center-catch-up.coordinator`        | `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS`      | 5 min                   |
| `cost-center-allocation.coordinator`      | `BILLING_COST_CENTER_ALLOCATION_CRON` (Cron)    | am 5., 03:30            |
| `vehicle-reminders.coordinator`           | `BILLING_VEHICLE_REMINDERS_CRON` (Cron)         | täglich 06:15           |

Die Koordinatoren der Buchhaltung werden nur registriert, wenn `BILLING_ACCOUNTING_ENABLED=true` gesetzt ist (beim Ausschalten werden sie aus Valkey entfernt); solange die Voraussetzungen der Buchhaltung fehlen, tun sie außerdem nichts. Siehe [Buchhaltung](../features/accounting.md). Ausnahme: `accounting-fx-rates.coordinator` wird immer registriert, weil Berichte Belege in Fremdwährung auch ohne Buchhaltung umrechnen. Er ruft die EZB-Kurse nur ab, wenn ein Mandant die Buchhaltung oder eine andere funktionale Währung als EUR nutzt oder ein Beleg in einer anderen Währung als EUR existiert (reine EUR-Installationen stellen keine ausgehende Verbindung her). Beim ersten Abruf (noch kein EZB-Kurs gespeichert) wird einmalig der Feed mit dem Verlauf der letzten 90 Tage gelesen, damit aktuelle Belege sofort umgerechnet werden können. Kurse lassen sich auch auf der Console-Seite _Wechselkurse_ festlegen oder abrufen (siehe [Buchhaltung: Wechselkurse ohne Buchhaltung](../features/accounting.md#wechselkurse-ohne-buchhaltung)). Die Koordinatoren der Kostenstellen werden immer registriert: Der Catch-up bucht Belege auf Kostenstellen, der Umlage-Koordinator wendet die aktiven Umlageschlüssel für den Vormonat bei Mandanten mit `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN=true` an (siehe [Kostenrechnung](../features/cost-accounting.md)). Der Koordinator für Fahrzeugerinnerungen wird immer registriert: Er sendet die Webhooks für fällige und überfällige Fuhrparktermine (Wartung, Führerscheinkontrollen) einmal je Fälligkeitsdatum und löscht erfasste Positionen ohne Fahrt nach `BILLING_VEHICLE_POSITION_RETENTION_DAYS` (siehe [Fahrzeuge und Fahrtenbuch](../features/vehicles.md)). Der DATEV-Koordinator wird nur registriert, wenn `BILLING_DATEV_EXPORT_ENABLED=true` gesetzt ist. Der Koordinator für überfällige Rechnungen markiert auch Lieferantenrechnungen als überfällig. Der Koordinator für die Preisneuberechnung wird nur registriert, wenn `BILLING_PRICE_RECALC_ENABLED=true` gesetzt ist (Standard true). Siehe [Automatische tägliche Preisneuberechnung](../features/automatic-price-recalculation.md).

Der Job `update-check` ruft das neueste GitHub-Release ab, um verfügbare Anwendungsupdates zu melden (Zeitzone `UPDATE_CHECK_TIMEZONE`, Standard `Europe/Berlin`). Siehe [Anwendungsupdates](../features/application-updates.md).

Der Koordinator `search-reindex` verteilt `search-reindex.unit`-Jobs je Entität, um OpenSearch nach Upgrades nachträglich zu befüllen. Laufende Anlage-, Änderungs- und Löschvorgänge schreiben ebenfalls in die Indizes; `search-index-sync.unit` wiederholt fehlgeschlagene Live-Synchronisierungen. Siehe [Suchindizes](../features/search-indexes.md).

Die Job-IDs der Koordinatoren verwenden Punkte als Trennzeichen (z. B. `coordinator.subscription-billing`) über `buildCoordinatorJobId`.

### Einzel-Jobs (vom Worker verarbeitet)

Koordinatoren verteilen Einzel-Jobs wie:

- `subscription-billing.unit`
- `subscription-expiration.unit`
- `subscription-withdrawal.unit`
- `subscription-instant-cancel.unit`
- `subscription-provisioning.unit`
- `subscription-config-change.unit`
- `invoice-overdue.unit`
- `dunning.unit`: eine Rechnung (`dunning:invoice.{tenantId}.{invoiceId}`): öffnet oder schließt ihren Mahnfall, aktualisiert die aufgelaufenen Zinsen, stellt fällige Mahnungen aus (automatischer Modus), übergibt die Rechnung ans Inkasso (automatischer Inkassomodus) und verhängt oder hebt Leistungssperren auf. Der Koordinator reiht je Mandant jede mahnrelevante Rechnung ein (in Seiten zu `DUNNING_SCHEDULER_BATCH_SIZE`); Zahlungen auf gemahnte Rechnungen reihen die Rechnung sofort ein (siehe [Mahnwesen und Inkasso](../features/dunning.md))
- `invoice-auto-payment.unit`
- `open-position-invoice.unit`
- `renewal-reminder.unit`
- `subscription-item-update.unit`
- `backorder-retry.unit`
- `price-recalc.unit` (wenn `BILLING_PRICE_RECALC_ENABLED=true`)
- `plan-price-migrate.unit` (eingereiht bei einer Planänderung durch Administratoren, wenn `migrateExistingSubscriptions` true ist und sich kaufmännische Preisfelder ändern)
- Koordinator- und Einzel-Jobs für „Jetzt abrechnen“ durch Administratoren (`AdminBillNowJobName`)
- `datev-export.coordinator` und `datev-export.unit` (wenn `BILLING_DATEV_EXPORT_ENABLED=true`)
- `webhook-deliver`: Zustellung ausgehender Webhook-Benachrichtigungen
- `email-deliver`: Zustellung transaktionaler E-Mails (Handlebars + nodemailer)
- `search-reindex.unit` / `search-index-sync.unit`: nachträgliches Befüllen der OpenSearch-Indizes und erneute Versuche der Live-Synchronisierung
- `spooler.unit`: ein Spool-Job (Dokumentversand oder Ausdruck), eingereiht beim Anlegen des Jobs (ein Queue-Eintrag je Spool-Job), 3 Versuche mit exponentiellem Backoff (siehe [Spooler](../features/spooler.md))
- `document-reminders.unit`, `document-expiration.unit`, `document-completion.unit`: je ein zu unterzeichnendes Dokument (Erinnerungen der aktiven Signaturstufe, Ablauf, wiederholter Abschluss eines in `completing` hängenden Dokuments), siehe [Dokumente und E-Signaturen](../features/documents-and-signatures.md)

Die BullMQ-Werte für `jobId` verhindern doppelte aktive Arbeit für dieselbe Entität. Eigene Job-IDs verwenden `.` als Trennzeichen und nur zulässige Zeichen (alphanumerisch, `.`, `-`, `_`, `~`).

Die Job-IDs der Einzel-Jobs für „Jetzt abrechnen“ durch Administratoren gelten je Request (`admin-bill-now:user.{tenantId}.{userId}.{requestId}`), damit ein vorhandener Datensatz des geplanten Jobs `open-position-invoice:user.{tenantId}.{userId}` die manuelle Abrechnung nicht blockiert.

Job-IDs der DATEV-Einzel-Jobs:

- Je Mandant: `datev-export.tenant.{tenantId}.{year}-{month}`
- Zusammengefasst: `datev-export.unified.{year}-{month}`

## Valkey (oder Redis) und Umgebungsvariablen der Queue

Die mitgelieferten Compose-Stacks betreiben **[Valkey](https://valkey.io)**, den quelloffenen, Redis-kompatiblen In-Memory-Speicher. Valkey und Redis (7.2+) sind hier austauschbar. Konfigurieren Sie die Verbindung mit den Variablen `VALKEY_*` oder den älteren Namen `REDIS_*`. Sind beide gesetzt, hat die Familie Vorrang, die zu `CACHE_CLIENT` passt (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`); die andere dient als Fallback.

| Variable                    | Zweck                                                                                                                        | Standard (lokales Compose)    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `VALKEY_HOST`               | Hostname von Valkey                                                                                                          | `valkey` in Compose           |
| `VALKEY_PORT`               | Port von Valkey im Netzwerk                                                                                                  | `6379`                        |
| `VALKEY_HOST_PORT`          | Abbildung auf den Host-Port in Compose                                                                                       | `6380`                        |
| `VALKEY_PASSWORD`           | Optionales Passwort                                                                                                          | leer                          |
| `VALKEY_DB`                 | Datenbankindex von Valkey                                                                                                    | `0`                           |
| `VALKEY_KEY_PREFIX`         | Namespace der Schlüssel                                                                                                      | `decabill-billing`            |
| `CACHE_CLIENT`              | Client-Bibliothek für alle Valkey-Verbindungen (BullMQ-Queues, Caches, Update-Status): `glide` (Valkey GLIDE) oder `ioredis` | `glide`                       |
| `QUEUE_ROLE`                | `api`, `scheduler`, `worker` oder `all`                                                                                      | `api` im API-Container        |
| `QUEUE_WORKER_CONCURRENCY`  | Standardparallelität der Worker                                                                                              | `5`                           |
| `QUEUE_BULL_BOARD_ENABLED`  | Bull-Board-Oberfläche nur in API / `all` einbinden                                                                           | `true` für die API in Compose |
| `QUEUE_BULL_BOARD_PATH`     | Route von Bull Board                                                                                                         | `/admin/queues`               |
| `QUEUE_BULL_BOARD_USERNAME` | Benutzername für HTTP Basic                                                                                                  | `admin`                       |
| `QUEUE_BULL_BOARD_PASSWORD` | Passwort für HTTP Basic (erforderlich)                                                                                       | `bullmq` im lokalen Compose   |

Die Variablen für Scheduler-Intervalle (`BILLING_SCHEDULER_INTERVAL`, `EXPIRATION_SCHEDULER_INTERVAL`, `CONFIG_CHANGE_SCHEDULER_INTERVAL` usw.) steuern die **Wiederholungsintervalle der Koordinatoren** in BullMQ. Die Rückforderung hängender Konfigurationsänderungen nutzt `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` (kein Intervall), siehe [Konfigurationsänderung von Abonnements](../features/subscription-config-change.md#betrieb).

## Docker Compose

`apps/decabill/backend-billing-manager/docker-compose.yaml` definiert:

- `valkey` (standardmäßig Host-Port **6380**)
- `backend-billing-manager` (API, `QUEUE_ROLE=api`, Port **3200**)
- `backend-billing-manager-scheduler` (`QUEUE_ROLE=scheduler`)
- `backend-billing-manager-worker` (`QUEUE_ROLE=worker`)

Valkey für die Abrechnung wird auf Host-Port **6380** veröffentlicht, damit es neben anderen Valkey-Instanzen auf **6379** laufen kann.

## Bull Board

Wenn Bull Board im API-Container aktiviert ist (`QUEUE_BULL_BOARD_ENABLED=true`, Standard im lokalen Compose):

- URL: **`http://localhost:3200/admin/queues`** (Port **3200** der Abrechnungs-API)
- Der Pfad liegt **nicht** unter dem globalen Nest-Präfix `/api`
- HTTP-Basic-Authentifizierung: `QUEUE_BULL_BOARD_USERNAME` / `QUEUE_BULL_BOARD_PASSWORD`
- Standardwerte im lokalen Compose: `admin` / `bullmq`; überschreiben Sie diese in der Produktion

In der Produktion schlägt der Start fehl, wenn das Board ohne Passwort aktiviert ist.

Abgeschlossene und fehlgeschlagene Jobs werden **nicht automatisch entfernt** (`removeOnComplete: false`, `removeOnFail: false`), damit der Ausführungsverlauf sichtbar bleibt. Betrachten Sie die **letzten drei Läufe** und **48 Stunden** als Mindestaufbewahrung, bevor Sie manuell aufräumen.

Einzel-Jobs nutzen eine **stabile jobId** als Sperre für laufende Arbeit: Solange ein Job mit dieser ID wartet oder aktiv ist, wird kein neuer eingereiht. Vor dem Hinzufügen entfernt `enqueueUnitJob` einen abgeschlossenen oder fehlgeschlagenen Datensatz mit derselben ID und reiht den nächsten Lauf ein. BullMQ 5 behandelt ein zweites Hinzufügen mit dieser ID als erfolgreiche Leeroperation; ohne diesen Schritt blieben Koordinatoren (z. B. `contributor-collect`) hinter der Aufbewahrung in Bull Board hängen.

Die Routen von Bull Board umgehen die Origin-Erlaubnisliste der API und den HybridAuthGuard, damit Aktionen im Dashboard (Retry, Löschen, Aufräumen) mit Basic-Authentifizierung im Browser funktionieren.

Worker- und Scheduler-Container setzen `QUEUE_BULL_BOARD_ENABLED=false`, damit sie keinen HTTP-Server nur für Bull Board starten.

## Mandantenkontext in Jobs

Einzel-Jobs ermitteln `tenant_id` aus den Daten des Job-Payloads, damit mandantenfähige Abrechnungsläufe auf ihren Mandanten beschränkt bleiben. Siehe `resolve-billing-job-tenant-id.ts` im Queue-Modul des Billing Managers.

## Weiterführende Dokumentation

- **[Umgebungskonfiguration](./environment-configuration.md)** Variablen für Valkey und Scheduler
- **[Lokale Entwicklung](./local-development.md)** `QUEUE_ROLE=all` lokal
- **[Docker-Bereitstellung](./docker-deployment.md)** Compose-Dienste
- **[Mandantenfähigkeit](../features/multi-tenancy.md)** `X-Tenant` und `TENANTS`

---

_Hinweise zur Härtung der Queues in der Produktion finden Sie in der [Produktions-Checkliste](./production-checklist.md)._
