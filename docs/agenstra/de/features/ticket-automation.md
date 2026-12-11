<!-- nav: Ticket-Automatisierung -->

# Ticket-Automatisierung

Workspace-Tickets können **autonomes Prototyping** ausführen: Der Agent-Controller plant die Arbeit ein, bereitet den Git-Workspace des Agenten vor, steuert den entfernten Agenten über Chat-Runden, führt optional Verifier-Befehle aus und erstellt anschließend einen Commit und pusht ihn. Die Läufe lassen sich über REST, Echtzeit-Ereignisse des Boards und automatisierungsbezogene Payloads im Chat verfolgen.

Ticket-Boards, Migration und API-Einstiegspunkte beschreibt [Tickets und Workspaces](./tickets-and-workspaces.md).

## Voraussetzungen

Die Automatisierung startet nur, wenn **alle** folgenden Bedingungen erfüllt sind:

1. **Automatisierung pro Ticket** `ticket_automation.eligible` ist true (am Ticket als Automatisierungsberechtigung sichtbar; Konfiguration über `GET/PATCH /tickets/{ticketId}/automation`).
2. **Agentenautonomie** Für den Workspace existiert mindestens eine Zeile in `client_agent_autonomy` mit `enabled = true` für den Agenten, der die Arbeit ausführen soll. Konfiguration über `GET/PUT /clients/{id}/agents/{agentId}/autonomy` (Workspace-Manager; `403`-Fälle siehe OpenAPI).
3. **Ticketstatus** Der Status ist `todo` oder `in_progress`.
4. **Zulässige Umgebungen** Ist `allowed_agent_ids` in der Automatisierungszeile des Tickets nicht leer, muss der infrage kommende Agent in dieser Liste stehen. Ist die Liste leer, kann jeder Agent mit aktivierter Autonomie für den Workspace gewählt werden.
5. **Freigabe** Ist `requires_approval` true, muss das Ticket freigegeben sein (`approved_at` gesetzt) und darf nach dem Freigabezeitpunkt nicht bearbeitet worden sein (`updated_at <= approval_baseline_ticket_updated_at`). Verwenden Sie bei Bedarf `POST .../automation/approve` bzw. `.../unapprove`.
6. **Kein blockierender Lauf und kein Lease** Für das Ticket gibt es keinen Automatisierungslauf mit dem Status `running` und kein aktives Automatisierungs-Lease, dessen `expires_at` noch in der Zukunft liegt.
7. **Retry-Fenster** `next_retry_at` ist null oder liegt in der Vergangenheit (nach Fehlschlägen kann der Controller einen kurzen Backoff setzen, bevor das Ticket wieder infrage kommt).

Der Controller ermittelt die Kandidaten mit einer SQL-Abfrage, die `tickets`, `ticket_automation` und `client_agent_autonomy` (`enabled = true`) verknüpft. Haben mehrere Agenten Autonomie aktiviert und ist `allowed_agent_ids` leer, kann dasselbe Ticket als mehrere Kandidaten erscheinen (einer pro Agent); durch Eingrenzen von `allowed_agent_ids` binden Sie die Arbeit an bestimmte Agenten.

## Hintergrund-Jobs (BullMQ)

Der **Backend Agent Controller** registriert auf Valkey (BullMQ) einen wiederkehrenden **Koordinator**-Job. Jeder Koordinator-Durchlauf reiht höchstens **N** **Unit**-Jobs ein (einen pro Ticketkandidat). Worker verarbeiten die Unit-Jobs parallel; die Deduplizierung über die BullMQ-`jobId` und Leases in der Datenbank verhindern doppelte Starts.

Umgebungsvariablen für den Betrieb (siehe [Umgebungskonfiguration](../deployment/environment-configuration.md) und [Hintergrund-Jobs](../deployment/background-jobs.md)):

- `AUTONOMOUS_TICKET_SCHEDULER_INTERVAL_MS`. Wiederholungsintervall des Koordinators in Millisekunden (Standard: `60000`).
- `AUTONOMOUS_TICKET_SCHEDULER_BATCH_SIZE`. Maximale Anzahl Kandidaten, die pro Koordinator-Durchlauf eingereiht werden (Standard: `5`).

Für diesen Weg gibt es keinen eigenen HTTP-Aufruf zum Starten eines Laufs: Infrage kommende Tickets werden aufgegriffen, sobald ein Worker ihren Unit-Job verarbeitet.

## Phasen eines Laufs (Überblick)

1. **Lease** Ein pessimistisches Lease verhindert, dass parallele Durchläufe die Arbeit doppelt starten; die Lease-Dauer ergibt sich aus `max_runtime_ms` der Autonomie (Standard: eine Stunde).
2. **Workspace-Vorbereitung** Workspace bereinigen und `fetch` im Agent-Container ausführen; den Basis-Branch aus `default_branch_override` oder den Repository-Standards wählen (`main`, dann `master`, dann der erste lokale Branch, sonst `main`).
3. **Branch-Strategie** Gemäß den Automatisierungseinstellungen des Tickets:
   - `reuse_per_ticket` (Standard): Branch-Name `automation/ticket/{erste 8 Zeichen der Ticket-UUID}`; wird wiederverwendet, falls vorhanden, sonst aus der Basis erstellt.
   - `new_per_run`: kurzlebiger Branch `automation/run/{erste 8 Zeichen der Lauf-UUID}` pro Lauf.
   - `force_new_automation_branch_next_run`: erzwingt zusammen mit `reuse_per_ticket` für den nächsten Lauf einmalig einen kurzlebigen Branch und setzt das Flag danach zurück.
4. **Optionale Vorab-Verbesserung** Ist `pre_improve_ticket` der Autonomie true, bittet eine Chat-Runde den Agenten, nur das Ticket zu präzisieren (ohne Implementierung).
5. **Implementierungsschleife** Bis zu `max_iterations` entfernte Chat-Runden (Standard: `20`). Jede Runde nutzt eine OpenCode-Automatisierungssitzung mit sitzungsbezogenen Allow-all-Berechtigungen und einem strukturierten Rundenstatus per `json_schema`. Jeder Lauf beginnt in einer neuen, versteckten Sitzung (die erste Runde wird mit `continue: false` gesendet); spätere Runden desselben Laufs setzen sie fort. So sammeln sich keine Transkripte früherer Läufe an, und das Kontextticket jeder Runde bleibt für Tool-Aufrufe auflösbar. Die Schleife endet nur dann erfolgreich, wenn die strukturierte Ausgabe `status: "complete"` meldet.
6. **Verifizierung** Ist ein `verifier_profile` mit `commands` konfiguriert, laufen diese Befehle im Workspace des Agenten (mit begrenztem Timeout); jeder Exit-Code ungleich null lässt den Lauf fehlschlagen.
7. **Abschluss** Änderungen stagen, eine Betreffzeile im Stil von Conventional Commits erzeugen (mit Fallback), `git commit` und `git push` ausführen, sofern der Arbeitsbaum nicht bereits sauber ist.
8. **Erfolg** Laufstatus `succeeded`, Ticketstatus wird auf **`prototype`** gesetzt, Fehlerzähler werden zurückgesetzt, das Lease wird freigegeben, und Board- sowie Aktivitätsereignisse werden gesendet.

### Unbeaufsichtigte OpenCode-Sitzungen

Reservierte Suffixe für fortgesetzte Sitzungen (`-ticket-auto-pre`, `-ticket-auto-loop`, `-ticket-auto-commit-msg`) erzeugen **versteckte, kurzlebige** OpenCode-Sitzungen, die:

- einen sitzungsbezogenen Berechtigungssatz anwenden (`allow` für alle Aktionen), damit interaktive Ask-/Deny-Regeln aus der Worker-UI-Konfiguration den Lauf nicht blockieren.
- verbleibende Berechtigungsanfragen (`always`) und Rückfragen nur in diesen Sitzungen automatisch beantworten; interaktive Chat-Suffixe bleiben unverändert.
- den Plattform-Agenten `agenstra-automation` und den Skill `agenstra-ticket-automation` erzwingen (bei der Konfigurationssynchronisierung eingefügt, sodass UI-Overlays sie nicht entfernen können). Der Skill beschreibt das Protokoll für den strukturierten Status; die Erkennung des Abschlusses stützt sich ausschließlich auf die strukturierte Ausgabe.
- Der Plattform-Skill wird vor dem Anwenden der Worker-Konfiguration ausschließlich unter `/opt/agenstra/skills/agenstra-ticket-automation/SKILL.md` installiert, mit root als Eigentümer und Lesezugriff für den Runtime-Benutzer. Sein Verzeichnis gehört root und ist für den Worker nicht beschreibbar; übergeordnete Verzeichnisse müssen root gehören, dürfen keine Symlinks sein und keine Schreibrechte für Gruppe oder andere haben. Die Synchronisierung ersetzt die Skill-Datei atomar, ohne vorhandenen Datei-Symlinks oder Hardlinks zu folgen, und weist unsichere Verzeichnisse zurück. Der root-Installer verwendet einen absoluten System-Launcher und eine saubere Umgebung mit einem reinen System-`PATH`, niemals vom Worker kontrollierte Programme. Bestehende Skill-Verzeichnisse im Besitz des Workers werden bei einer erneuten Synchronisierung abgesichert. Der absolute Pfad wird in `skills.paths` registriert; in `/app/.opencode` werden keine Plattformdateien geschrieben. So bleibt `OPENCODE_CONFIG_DIR` unverändert (eine Änderung würde eine separate Vorrangebene für die Konfiguration einführen). Installationsfehler lassen die Synchronisierung ausdrücklich fehlschlagen. Die Wire-Revision der Plattform wird erhöht, damit bestehende Umgebungen neu synchronisieren. Ältere projektlokale Kopien werden nicht automatisch gelöscht: Entfernen Sie nur nachweislich von Agenstra erzeugte Kopien, nachdem Sie geprüft haben, ob sie im Projekt bearbeitet oder per Git versioniert wurden, und lassen Sie alle übrigen `.opencode`-Inhalte unangetastet.
- Transkripte aus dem primären Chatverlauf des Benutzers heraushalten; der Fortschritt des Laufs erscheint weiterhin über Automatisierungskarten im Chat bzw. Board-Ereignisse.

Die Voraussetzungen für Ticketfreigabe und Agentenautonomie gelten weiterhin. Nur reservierte Automatisierungssitzungen umgehen interaktive Berechtigungsabfragen.

### Plattformaktionen (Opt-ins)

Änderungen an der Plattform über den MCP-Server `agenstra` sind nicht durch den Allow-all-Berechtigungssatz abgedeckt; während eines Laufs kann niemand sie freigeben. Deshalb legen die Automatisierungseinstellungen (`PATCH /tickets/{ticketId}/automation`) fest, was Läufe tun dürfen. Beide Listen sind standardmäßig leer und wie die übrigen Einstellungen **freigaberelevant** (eine Änderung hebt die Freigabe auf und wird als Aktivität der Automatisierungseinstellungen protokolliert):

| Einstellung                   | Werte                                                   | Wirkung                                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `allowedContentWrites`        | `ticket.create`, `ticket.update`, `ticket.comment`, ... | Ticketänderungen (`agenstra_content_*`) innerhalb des Baums des automatisierten Tickets; siehe [Agent Context MCP](../ai-agents/context-mcp.md#inhaltsänderungen)                                 |
| `allowedDeploymentOperations` | `deployment.trigger`, `deployment.cancel`               | Aktionen für Deployment-Läufe (`agenstra_deployments_trigger` / `_cancel_run`); zusätzlich gelten die Workflow-Regeln; siehe [Deployments](./deployment.md#aktionen-und-freigaben-von-umgebungen) |

Der Controller prüft sie bei jedem Request erneut: Die Umgebung muss genau einen aktiven Automatisierungslauf haben, und das Ticket dieses Laufs muss die Operation erlauben (andernfalls `403`).

Die Tests `opencode-config-sync-progress` des Managers enthalten optionale Sicherheitsprüfungen für Worker. Setzen Sie `AGENSTRA_WORKER_SECURITY_TEST_IMAGE` auf ein lokal verfügbares Worker-Image, wenn Sie diese Suite ausführen, um Link-Behandlung, Eigentümerschaft, reinen Lesezugriff des Workers und den Schutz vor vom Worker kontrollierten Programmen zu prüfen. Jede Prüfung nutzt einen Wegwerf-Container ohne Netzwerk und ohne Host-Mounts; ist die Variable nicht gesetzt, werden diese Prüfungen übersprungen.

Entfernte Chat-Runden und die Erzeugung von Commit-Nachrichten werden in den Nutzungsstatistiken als Interaktionsarten `autonomous_ticket_run_turn` und `autonomous_ticket_commit_message` erfasst (siehe [Nutzungsstatistiken](./usage-statistics.md)).

## Fehler und Wiederholungen

Fehler führen zu einem endgültigen Laufstatus (`failed`, `timed_out`, `escalated`, `cancelled`) und können den Ticketstatus ändern. Sieht die Richtlinie ein **erneutes Einreihen** vor, wird `next_retry_at` auf etwa **eine Minute** in der Zukunft gesetzt, damit der Scheduler nicht in einer Endlosschleife läuft; `consecutive_failure_count` wird erhöht.

Beispiele (nicht abschließend): Ein fehlender strukturierter Abschlussstatus oder ein budgetbedingter Timeout setzen das Ticket in der Regel zurück in Richtung `todo` und reihen es erneut ein; eine Eskalation an Menschen beendet das erneute Einreihen; ein Lease-Konflikt überspringt den Start eines Laufs, plant aber eine Wiederholung ein. Die Produktrichtlinie ist zentral im Code festgelegt (`routeAutomationFailure` in der Agent-Controller-Bibliothek); passen Sie sie dort an, wenn sich das Verhalten ändert.

## HTTP und Echtzeit

- **REST** `GET/PATCH /tickets/{ticketId}/automation`, Freigeben/Freigabe zurücknehmen, Läufe auflisten, Laufdetails, Abbrechen (im bereitgestellten Controller alles unter `/api`). Siehe [Backend Agent Controller](../applications/backend-agent-controller.md).
- **Autonomie** `GET/PUT .../clients/{id}/agents/{agentId}/autonomy` und Auflistung der aktivierten Agenten.
- **Manager (über Proxy)** `POST .../vcs/workspace/prepare-clean` und `POST .../automation/verify-commands` unterstützen die Automatisierung; siehe [Versionsverwaltung](./version-control.md).
- **Echtzeit** `ticketAutomationUpsert`, `ticketAutomationRunUpsert`, `ticketAutomationRunStepAppended` im Namespace `tickets`; Chat-Clients können Automatisierungs-Payloads auch über `clients` erhalten. Siehe [WebSocket-Kommunikation](./websocket-communication.md) und die AsyncAPI.
- **Webhooks** `ticket_automation_run.created` beim Start eines Laufs und `ticket_automation_run.completed` an seinem Ende (Ergebnis in `status`, dazu `failureCode` / `cancellationReason`); Änderungen am Ticketstatus durch Läufe veröffentlichen `ticket.updated`. Die Zusammenfassung des Laufs ist nie enthalten. Siehe [Webhooks](./webhooks.md).
- **PAT-Scopes** Persönliche Zugriffstoken, die Plattformaktionen erlauben, benötigen zusätzlich die gespiegelten Scopes (`tickets:write`, `deployments:write`). Um eine Automatisierung freizugeben oder ohne Freigabe laufen zu lassen, ist `agent_vcs:write` erforderlich (Läufe erstellen Commits und pushen). Siehe [Authentifizierung](./authentication.md#scope-modell).

## Weiterführende Dokumentation

- [Tickets und Workspaces](./tickets-and-workspaces.md) Board, Migration, API für die Automatisierung
- [Backend Agent Controller](../applications/backend-agent-controller.md) HTTP-Routen und WebSocket-Namespaces
- [Frontend Agent Console](../applications/frontend-agent-console.md) Einstiegspunkte in der Konsole
- [Versionsverwaltung](./version-control.md) Workspace-Vorbereitung und verify-commands
- [WebSocket-Kommunikation](./websocket-communication.md) Ereignisse für `tickets` und `clients`
- [Umgebungskonfiguration](../deployment/environment-configuration.md) Variablen für Scheduler und Timeout der Commit-Nachricht
