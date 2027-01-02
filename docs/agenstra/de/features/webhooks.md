<!-- nav: Webhooks -->

# Webhooks (Agenstra)

Mit ausgehenden Webhook-Benachrichtigungen registrieren Instanzadministratoren HTTPS-Endpunkte, die strukturierte Ereignisse des Controllers empfangen.

## Zugriff

- **Admin-Oberfläche:** `/webhooks` in der Agent-Konsole
- **REST-API:** `/admin/webhooks` (Admin-Rolle oder API-Schlüssel)
- **Geltungsbereich:** Endpunkte gelten instanzweit (`scope_key = instance`). Eine optionale `client_id` an einem Endpunkt beschränkt die Zustellung auf Ereignisse dieses Workspaces.

## Konsole

Die Webhook-Seite der Agent-Konsole listet die Endpunkte mit Status, Methode und Anzahl der abonnierten Ereignisse auf; die Zeilenaktionen (Zustellungen, Test, Bearbeiten, Signaturgeheimnis erneuern, Aktivieren / Deaktivieren, ID kopieren, Löschen) finden Sie im Kontextmenü der Zeile.

- **Lesbare Ereignisnamen:** Die Ereignisauswahl im Dialog zum Anlegen bzw. Bearbeiten zeigt jedes Ereignis mit einem lesbaren Namen, einer Beschreibung in einem Satz und darunter dem rohen Ereignistyp (z. B. `ticket.comment.created`). Die Suche durchsucht Name, Beschreibung und rohen Typ. Zustellungen und Testergebnisse zeigen den lesbaren Namen; fahren Sie mit der Maus darüber, um den rohen Typ zu sehen. Ereignistypen, die die Konsole noch nicht kennt, werden mit einem aus dem Typ abgeleiteten Namen angezeigt.
- **Erneuern des Signaturgeheimnisses:** **Signaturgeheimnis erneuern** im Kontextmenü der Zeile fragt, wie lange das alte Geheimnis weiter gültig bleibt (sofort, 1 Stunde, 24 Stunden (Standard) oder 7 Tage). Während dieser Überlappung wird jede Zustellung mit beiden Geheimnissen signiert. Das neue Geheimnis wird einmalig mit einer Schaltfläche zum Kopieren angezeigt, zusammen mit dem Datum, bis zu dem das alte Geheimnis gültig bleibt; nach dem Schließen des Dialogs lässt es sich nicht mehr anzeigen.
- **Gleichzeitige Änderungen:** Hat jemand anderes den Webhook inzwischen geändert, zeigt die Konsole beide Stände, bevor etwas gespeichert wird. API-Clients senden die `version` des Webhooks im Header `X-Entry-Version` und erhalten 409 mit dem gespeicherten Webhook; ohne den Header gilt die letzte Änderung.

## Authentifizierungsmodi

Wie bei Decabill: `none`, `authorization`, `custom_header` oder `query_param` (nur GET). Zustellungen enthalten HMAC-Header `Forepath-Signature`.

## Signaturen und Erneuern des Geheimnisses

Jede Zustellung trägt `Forepath-Signature: t=<unix seconds>,v1=<hex>`, wobei `v1` ein HMAC-SHA256 mit dem Signaturgeheimnis des Endpunkts über `<t>.<raw request body>` ist. Prüfen Sie die Signatur mit einem Vergleich in konstanter Zeit und weisen Sie Zeitstempel zurück, die älter als einige Minuten sind.

Das Signaturgeheimnis wird einmalig beim Anlegen des Endpunkts angezeigt. Um es zu ersetzen, verwenden Sie **Signaturgeheimnis erneuern** in der Konsole (siehe [Konsole](#konsole)) oder rufen `POST /admin/webhooks/{id}/rotate-secret` auf (Scope `webhooks:admin`, Admin-Rolle). Die Antwort enthält das neue `signingSecret` (ebenfalls nur einmal angezeigt) und `previousSigningSecretExpiresAt`:

- Während des Überlappungsfensters (`overlapHours`, Standard 24, maximal 168) tragen Zustellungen eine `v1=`-Signatur pro aktivem Geheimnis, die neueste zuerst (`t=...,v1=<new>,v1=<old>`). Akzeptieren Sie eine Zustellung, wenn **irgendein** `v1`-Wert zu Ihrem Geheimnis passt, und stellen Sie Ihren Empfänger zu einem beliebigen Zeitpunkt innerhalb des Fensters auf das neue Geheimnis um.
- `{ "overlapHours": 0 }` widerruft das alte Geheimnis sofort (verwenden Sie das nach einem Leak).
- Erneuern Sie während einer Überlappung erneut, ersetzt das neue Geheimnis das ältere vorherige.

## Sichere Zustellung

Webhook-URLs müssen HTTPS verwenden und zu öffentlichen Adressen auflösen. Der Zustell-Client verbindet sich nur mit Adressen, die diese Prüfung beim Verbindungsaufbau bestanden haben (kein zweiter DNS-Lookup zwischen Prüfung und Verbindung, sodass DNS-Rebinding eine Zustellung nicht auf einen internen Host umleiten kann), folgt nie Weiterleitungen und speichert höchstens 8 KiB der Antwort des Empfängers. DNS- und Netzwerkfehler werden mit einer allgemeinen Meldung erfasst; Details stehen in den Serverlogs. Private bzw. Loopback-Ziele und unverschlüsseltes HTTP sind nur erlaubt, wenn `NODE_ENV` ausdrücklich `development` oder `test` ist.

## Benennung von Ereignissen

Ereignistypen folgen in allen Forepath-Anwendungen einer einheitlichen Konvention (im Stil von Stripe / Standard Webhooks, siehe [Benennung von Webhook-Ereignissen](../../../forepath/features/webhook-events.md)). Das Benachrichtigungsmodul prüft sie beim Start:

- `<resource>.<action>`, z. B. `ticket.created`, `agent.deleted`
- `<resource>.<child>.<action>` nur, wenn `<child>` ein abhängiger Datensatz mit eigener ID ist, z. B. `ticket.comment.created`, `search.document.sync_failed`
- Segmente in Kleinbuchstaben und `snake_case`, insgesamt zwei oder drei Segmente
- `<resource>` ist die Singularform der Ressource des passenden PAT-Scopes (`tickets:read` → `ticket.*`, `agents:read` → `agent.*`, `knowledge:read` → `knowledge_node.*`)
- `<action>` ist ein Verb im Partizip Perfekt (`created`, `updated`, `deleted`, `failed`) oder der resultierende Zustand (`available`). Attributänderungen verwenden `<noun>_<verb>` (`chat_failed`, `isolation_overridden`)
- Modi, Arten und Plugin-Schlüssel sind nie ein Segment. Sie sind Payload-Felder (`ownerType`, `level`, `mode`)
- Dasselbe Konzept verwendet in jeder Anwendung denselben Ereignistyp. Identität (`user.*`), Anwendungsupdates (`application.*`), Suche (`search.*`), Tickets (`ticket.*`, `ticket.comment.created`) und Anhänge (`attachment.*`) werden mit Decabill geteilt.

### Umbenannte Ereignisse

Die Migration `UnifyAgenstraWebhookEventNames1793800000000` schreibt gespeicherte Endpunkt-Abonnements und das Zustellprotokoll um. Empfänger, die nach `type` verzweigen, müssen die neuen Namen akzeptieren:

| Bisher                                                              | Aktuell                                                                                        |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `agent.chat.failed`                                                 | `agent.chat_failed`                                                                            |
| `agent.isolation_override`                                          | `agent.isolation_overridden`                                                                   |
| `environment.created`, `environment.updated`, `environment.deleted` | `environment_variable.created`, `environment_variable.updated`, `environment_variable.deleted` |

In Agenstra bezeichnet „environment“ die Agent-Umgebung selbst. Die alten `environment.*`-Ereignisse beschrieben Umgebungs**variablen** und wurden deshalb umbenannt.

## Ereignis-Hülle

```json
{
  "id": "uuid",
  "object": "event",
  "type": "ticket.created",
  "application": "agenstra",
  "tenant_id": null,
  "client_id": "workspace-uuid",
  "data": { "object": {} }
}
```

## Ereigniskatalog

Ereignisse veröffentlicht der Dienst **agent-controller**, nachdem weitergeleitete Operationen abgeschlossen sind oder wenn er Chat-Verkehr in Echtzeit beobachtet.

### Workspace und Tickets

- `client.created`, `client.updated`, `client.deleted`
- `client.deprovision_failed`: Beim Löschen eines bereitgestellten Workspaces konnte dessen Server beim Provider nicht gelöscht werden (`reason`: `provider_unavailable` oder `delete_failed`). Der Workspace wird trotzdem gelöscht; der Server läuft möglicherweise weiter und muss beim Provider entfernt werden
- `ticket.created`, `ticket.updated`, `ticket.deleted`
- `ticket.comment.created`
- `attachment.created`, `attachment.deleted`: Eine Datei wurde an ein Ticket, eine Wissensseite oder einen Chat angehängt bzw. daraus entfernt (`ownerType` ist `ticket`, `knowledge_page` oder `chat`)
- `knowledge_node.created`, `knowledge_node.updated`, `knowledge_node.deleted`: Ein Wissensordner oder eine Wissensseite wurde angelegt, geändert (Titel, übergeordnetes Element, Reihenfolge, Inhalt) oder gelöscht. Das umfasst externe Importe und Duplikate. Der `content` einer Seite ist nie enthalten
- `knowledge_relation.created`, `knowledge_relation.deleted`: Eine Seite oder ein Ticket wurde mit einer Seite, einem Ordner oder einem Ticket verknüpft (bzw. die Verknüpfung aufgehoben), einschließlich Verknüpfungen aus externen Importen
- `chat_plan.created`, `chat_plan.updated`, `chat_plan.executed`, `chat_plan.failed`, `chat_plan.canceled`: Ein Chat-Plan wurde gestartet, bearbeitet (von einem Benutzer oder dem Agenten), ausgeführt, ist fehlgeschlagen oder wurde abgebrochen. Prompt, Plan-Markdown, Zusammenfassung und Fehlermeldung sind nie enthalten
- `graph.build_failed`: Der Graph-Snapshot des Workspaces konnte nicht erstellt werden (der vorherige Graph bleibt verfügbar). Der Fehlertext ist nie enthalten

**Kaskaden:** Das Löschen eines Workspaces (`client.deleted`) oder einer Agent-Umgebung (`agent.deleted`) entfernt deren Tickets, Wissensknoten, Beziehungen, Pläne, Aufgaben, Chat-Sitzungen und andere untergeordnete Datensätze, ohne für jeden untergeordneten Datensatz ein Löschereignis zu veröffentlichen. Behandeln Sie das Löschereignis des übergeordneten Elements als Löschung aller darunterliegenden Elemente.

**Unteraufgaben:** Unteraufgaben sind Tickets mit einer `parentId`. Das Hinzufügen einer Unteraufgabe veröffentlicht `ticket.created` (die Payload enthält `parentId`). Das Entfernen einer Unteraufgabe veröffentlicht `ticket.deleted`. Ein Wechsel des übergeordneten Tickets veröffentlicht `ticket.updated` mit der neuen `parentId`. Das übergeordnete Ticket erhält **kein** eigenes Ereignis, wenn sich seine Unteraufgaben ändern.

**Weitere Ticketänderungen:** Externe Importe veröffentlichen `ticket.created` / `ticket.updated`; das Übernehmen einer KI-generierten Beschreibung und Statusänderungen durch die Ticket-Automatisierung (Laufstart, Erfolg, Fehlschlag, Abbruch) veröffentlichen `ticket.updated`. Das Verschieben eines Ticketbaums in einen anderen Workspace veröffentlicht für jedes verschobene Ticket `ticket.updated`, zugestellt an den Ziel-Workspace, mit `previousClientId` auf den Quell-Workspace gesetzt.

**Kommentare:** Das Hinzufügen eines Kommentars veröffentlicht `ticket.comment.created`. Kommentare lassen sich über die API weder aktualisieren noch löschen; daher gibt es keine Aktualisierungs- oder Löschereignisse für Kommentare.

### Deployments

- `deployment_workflow.created`, `deployment_workflow.updated`, `deployment_workflow.deleted`: Ein Deployment-Workflow eines Workspaces wurde angelegt, geändert (einschließlich Aktivieren / Deaktivieren) oder gelöscht, von einem Konsolenbenutzer oder von einer Umgebung, die ihre eigenen Workflows verwaltet (`createdBy` / `updatedBy`: `user` oder `agent`, `createdByAgentId`). `approvalStatus` (`approved` / `pending`) und `approvedAt` zeigen, ob Läufe gestartet werden können; gibt ein Admin einen ausstehenden Workflow frei, wird `deployment_workflow.updated` veröffentlicht (es gibt kein separates Freigabeereignis; Freigaben geplanter Aufgaben veröffentlichen entsprechend `agent_task.updated`). `defaultInputs` sind nie enthalten
- `deployment_run.created`: Ein Deployment-Lauf wurde über Agenstra ausgelöst (Konsole, API oder eine Umgebung über den MCP-Server `agenstra`; `triggeredBy` ist `user` oder `agent`)
- `deployment_run.completed`: Ein verfolgter Lauf (einschließlich `external`-Läufen, die noch aktiv vom Provider synchronisiert wurden) wechselte zu `completed`; `conclusion` enthält das Ergebnis (`success`, `failure`, `cancelled`, ...). Läufe, die bereits abgeschlossen importiert werden, veröffentlichen dieses Ereignis nicht

Lauf-Payloads enthalten nie die `inputs` des Laufs, Logs oder Zugangsdaten von Verbindungen.

### Verbindungen und Importe

- `connection.created`, `connection.updated`, `connection.deleted`: Eine instanzweite Verbindung wurde angelegt, geändert oder gelöscht (`kind`: `deployment` für CI/CD-Provider, `atlassian` für Atlassian-Sites; `provider` nennt den Provider)
- `connection.test_failed`: Ein Verbindungstest ist fehlgeschlagen (die Testmeldung ist nie enthalten)
- `import_config.created`, `import_config.updated`, `import_config.deleted`: Eine externe Importkonfiguration eines Workspaces wurde angelegt, geändert (einschließlich Aktivieren / Deaktivieren) oder gelöscht
- `import_config.run_completed`, `import_config.run_failed`: Ein Importlauf der Konfiguration endete ohne bzw. mit Fehler (`hasError`; der Fehlertext ist nie enthalten)

Verbindungsereignisse gelten instanzweit (keine `client_id`). Zugangsdaten, Basis-URLs, Bezeichnungen, JQL-/CQL-Abfragen sowie Board- oder Space-Schlüssel sind nie enthalten.

### Geplante Aufgaben, Übergaben und Ticket-Automatisierung

- `agent_task.created`, `agent_task.updated`, `agent_task.deleted`: Eine geplante Agent-Aufgabe wurde angelegt, geändert (einschließlich Aktivieren / Deaktivieren und Freigabe) oder gelöscht, von einem Konsolenbenutzer, einem API-Client oder der Umgebung selbst (`createdByType` / `updatedByType`: `user` oder `agent`). `approvalStatus` (`approved` / `pending`) zeigt, ob sie laufen darf. Titel und Prompt der Aufgabe sind nie enthalten
- `agent_task_run.created`: Ein Aufgabenlauf hat begonnen (`trigger` ist `schedule` oder `manual`)
- `agent_task_run.completed`: Ein Aufgabenlauf ist beendet; `status` ist `succeeded` oder `failed` (`failed: true`), einschließlich Läufen, die wegen Zeitüberschreitung oder zu langen Wartens auf eine Übergabe fehlgeschlagen sind. Ausgabe, Transkript und Fehlertext sind nie enthalten
- `agent_handoff.created`: Ein Agent hat Arbeit an einen anderen Agenten des Workspaces übergeben (aus einem Chat oder einem Aufgabenlauf)
- `agent_handoff.completed`: Die Übergabe ist beendet; `status` ist `completed` (das Ziel hat geantwortet) oder `failed` (Fehler beim Ziel, Timeout oder der Aufgabenlauf hat das Warten beendet)
- `agent_handoff.delivery_failed`: Die Antwort konnte nicht dorthin zugestellt werden, wo die Übergabe erfolgte (Chat gelöscht, Aufgabenlauf beendet, Zustellversuche ausgeschöpft)
- `ticket_automation_run.created`: Ein autonomer Ticketlauf hat begonnen
- `ticket_automation_run.completed`: Der Lauf ist beendet; `status` ist `succeeded`, `failed`, `timed_out`, `escalated` oder `cancelled` (mit `failureCode` / `cancellationReason`)

Übergabe-Payloads enthalten nur IDs, Status, Tiefe und Zeitstempel, nie Titel, Nachricht oder Antwort. Payloads von Automatisierungsläufen enthalten nie die Zusammenfassung des Laufs oder die Ausgabe einzelner Schritte.

### Agenten (Umgebungen)

- `agent.created`, `agent.updated`, `agent.deleted`: Eine Agent-Umgebung wurde über den Controller angelegt, aktualisiert oder gelöscht
- `agent.started`, `agent.stopped`, `agent.restarted`: Der Container der Umgebung wurde über den Controller gestartet, gestoppt oder neu gestartet
- `agent.autonomy_updated`: Die Einstellungen der Ticket-Automatisierung (Autonomie) einer Umgebung wurden gespeichert (`changed` listet die Namen der Einstellungen auf, nie die Grenzwerte)
- `agent.session_failed`: Die Runtime-Sitzung des Agenten ist fehlgeschlagen
- `agent.permission_denied`: Dem Agenten wurde eine Berechtigung verweigert
- `agent.chat_failed`: Eine Chat-Runde ist fehlgeschlagen (`CHAT_ERROR`)

Agent-Payloads enthalten nie das generierte Agentenpasswort, Git-Remote-URLs oder Chat-Inhalte.

### Chat, Filter und Egress

- `chat_message.created`, Chat-Nachricht eines Benutzers oder Agenten in einer Workspace-Sitzung (die Payload kann `chatId` enthalten)
- `chat_session.created`, `chat_session.updated`, `chat_session.deleted` — Lebenszyklus einer für Benutzer sichtbaren Chat-Sitzung einer Agent-Umgebung
- `message_filter.triggered`, ein Nachrichtenfilter hat eine Nachricht verworfen, umgeschrieben oder markiert (umbenannt von `filter_rule.triggered`)
- `agent_config.updated`, eine Ebene der Agent-Konfiguration wurde gespeichert (global, Workspace oder Umgebung), eine Ebenendatei der Konfiguration wurde angelegt, geschrieben oder gelöscht (`changedFiles`), oder ein MCP-Server wurde autorisiert bzw. seine Autorisierung entfernt (`secretKeysChanged: ["mcp:<server>"]`)
- `agent_config.sync_failed`, das Anwenden der Konfiguration (`target: "config"`) oder einer Ebenendatei (`target: "files"`) auf eine Umgebung ist fehlgeschlagen (nicht bei aufgeschobenen Wiederholungen, solange die Umgebung nicht verfügbar ist). Wird einmal pro unterschiedlichem Fehler veröffentlicht, nur mit einem allgemeinen `code`
- `egress.blocked`, `egress.observed`, der Egress-Guard hat einen Request blockiert bzw. hätte ihn im Modus `monitor` blockiert (pro Übernahmedurchlauf zusammengefasst)
- `egress.guard_failed`, ein Egress-Guard-Sidecar hat einen Fehler gemeldet
- `egress.policy_applied`, `egress.policy_failed`, ein Egress-Richtlinienpaket wurde aktiviert bzw. abgelehnt (der letzte funktionierende Stand bleibt aktiv)

### Container-Isolation

- `isolation.sandbox_available`, die Isolationsstufe sandboxed (gVisor) eines Workspace-Hosts ist bereit
- `isolation.sandbox_unavailable`, die Stufe sandboxed eines Workspace-Hosts war bereit und ist es nicht mehr (Prüfung fehlgeschlagen, Runtime entfernt oder deaktiviert)
- `isolation.sandbox_kvm_available`, die Isolationsstufe sandboxed-kvm (gVisor auf KVM) eines Workspace-Hosts ist bereit
- `isolation.sandbox_kvm_unavailable`, die Stufe sandboxed-kvm eines Workspace-Hosts war bereit und ist es nicht mehr (Prüfung fehlgeschlagen, KVM oder Runtime entfernt oder deaktiviert)
- `isolation.microvm_available`, die Isolationsstufe microvm (KVM-microVM) eines Workspace-Hosts ist bereit
- `isolation.microvm_unavailable`, die Stufe microvm eines Workspace-Hosts war bereit und ist es nicht mehr (Prüfung fehlgeschlagen, KVM oder microVM-Image nicht verfügbar oder deaktiviert)
- `isolation.baseline_failed`, die Standard-Basis (`runc`) eines Workspace-Hosts ist fehlgeschlagen; der Host kann keine Umgebungen ausführen
- `agent.isolation_overridden`, eine Umgebung wurde mit einer schwächeren Isolationsstufe als empfohlen angelegt (bestätigte Benutzerentscheidung)
- `agent.sandbox_creation_failed`, eine Umgebung mit sandboxed, sandboxed-kvm oder microvm konnte nicht gestartet werden (wird nie mit einer schwächeren Runtime wiederholt)

Zustandswechsel eines Hosts werden anhand des zuletzt gespeicherten Fähigkeits-Snapshots des Controllers erkannt und pro Wechsel einmal veröffentlicht. Siehe [Container-Isolationsstufen](./container-isolation.md).

### Umgebungsvariablen von Agenten

- `environment_variable.created`, `environment_variable.updated`, `environment_variable.deleted`

Umgebungs-Payloads enthalten nur den **Namen** der Variablen und Metadaten; geheime **Werte sind nie enthalten**.

### Identität und Workspace-Mitgliedschaft

- `user.created`, `user.updated`, `user.deleted`. Das Sperren und Entsperren eines Benutzers sowie das Zurücksetzen seines Authenticators oder seiner Sicherheitsschlüssel veröffentlichen `user.updated` mit `changed` (`["locked"]`, `["unlocked"]`, `["totp_reset"]` oder `["webauthn_reset"]`) und ohne E-Mail-Adresse
- `mcp.settings_updated`: Ein Administrator hat die Einstellungen des [MCP-Servers](./mcp-server.md) geändert
- `client_user.created`, `client_user.deleted`

### Einstellungen

- `setting.updated`, `setting.deleted`: Eine überschriebene Einstellung wurde gespeichert oder zurückgesetzt (`layer`: `instance` für Systemeinstellungen der Konsole, `workspace` für überschriebene Workspace-Konfiguration mit `clientId`). Werte sind nie enthalten, auch nicht bei nicht geheimen Einstellungen; `isSecret` kennzeichnet Zugangsdaten

### Anwendungsupdates

Nur per Webhook (keine E-Mail). Ausgelöst vom Update-Prüfjob des Agent-Controllers und von Instanz-Heartbeats:

- `application.update_available` — ein neueres GitHub-Release wurde im Vergleich zur zuvor gespeicherten neuesten Version erkannt
- `application.update_check_failed` — die GitHub-Releases-API war nicht erreichbar oder hat einen Fehler zurückgegeben
- `application.instance_outdated` — nach einer erfolgreichen Prüfung ist eine Instanz in den Zustand `update_available` gewechselt
- `application.dependency_health_changed` — der Zustand von Valkey, Queue oder Datenbank hat sich für eine verfolgte Instanz geändert

Siehe [Anwendungsupdates](./application-updates.md).

### Ereignisse der Aufgabenzentrale

Nur per Webhook (keine E-Mail). Ausgelöst, wenn ein Admin in der [Aufgabenzentrale](./action-center.md) eine Aufgabe für alle stummschaltet oder eine solche Stummschaltung aufhebt (persönliche Stummschaltungen werden nicht veröffentlicht):

- `action_center.silence.created` — ein Typ oder Datensatz wurde für alle stummgeschaltet (oder das Ende wurde geändert)
- `action_center.silence.removed` — eine Stummschaltung wurde aufgehoben

Payload: `{ silenceId, itemType, itemId, audience: "everyone", until, actorUserId }` (`itemId` / `until` sind `null` für einen ganzen Typ bzw. bis zur Aufhebung).

### Suchindex

- `search.reindex.started`, `search.reindex.completed`, `search.reindex.failed`: Der Reindex-Koordinator von OpenSearch ist gelaufen (`failed` wird zusätzlich pro fehlgeschlagenem Batch ausgelöst, mit `entityType` und `offset`)
- `search.document.sync_failed`: Ein einzelnes Dokument konnte nicht in den Index geschrieben oder daraus entfernt werden (`entityType`, `id`, `action`, `error`, `failedAt`)

Diese Ereignisse gelten instanzweit (keine `client_id`).

### Provider-Hinweise

- `provider.notice`: Ein einsteckbarer Provider (Bereitstellungs-Provider, Kontextimport-Provider) hat etwas Wissenswertes gemeldet, zum Beispiel ein knapp werdendes Kontingent. `code` ist immer mit dem Provider-Schlüssel qualifiziert (`<providerKey>.<code>`), `severity` ist `success`, `info`, `warning` oder `danger`. Der Hinweis erscheint auch in der Konsole (Toast und Benachrichtigungscenter); Hinweise sind pro Provider und Workspace ratenbegrenzt
- `provider.notice_resolved`: Der Provider hat gemeldet, dass der Anlass eines früheren Hinweises mit `warning` oder `danger` behoben ist (gleicher `code` und Workspace). Wird nur gesendet, wenn ein offener Hinweis aufgelöst wurde; die Konsole markiert den Hinweis als behoben

## Payload-Beispiele

### `ticket.comment.created`

```json
{
  "id": "comment-uuid",
  "ticketId": "ticket-uuid",
  "authorUserId": "user-uuid",
  "body": "Looks good",
  "createdAt": "2026-07-01T11:00:00.000Z"
}
```

Die E-Mail-Adresse des Autors ist nie enthalten. Der Ticketinhalt `content` ist in Lebenszyklusereignissen von Tickets nie enthalten.

### `deployment_run.created` / `deployment_run.completed`

```json
{
  "id": "run-uuid",
  "clientId": "client-uuid",
  "workflowId": "workflow-uuid",
  "workflowName": "Deploy production",
  "agentId": null,
  "providerRunId": "123456789",
  "status": "completed",
  "conclusion": "success",
  "ref": "main",
  "sha": "4f2a…",
  "url": "https://github.com/acme/app/actions/runs/123456789",
  "triggeredBy": "user",
  "triggeredByUserId": "user-uuid",
  "startedAt": "2026-07-01T11:00:05.000Z",
  "completedAt": "2026-07-01T11:04:40.000Z",
  "createdAt": "2026-07-01T11:00:00.000Z"
}
```

### `agent_task.created` / `agent_task.updated` / `agent_task.deleted`

```json
{
  "id": "task-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "cronExpression": "0 9 * * 1-5",
  "timezone": "Europe/Berlin",
  "enabled": true,
  "approvalStatus": "approved",
  "approvedAt": "2026-07-01T09:00:00.000Z",
  "approvedByUserId": "user-uuid",
  "createdByType": "agent",
  "updatedByType": "user",
  "allowedHandoffAgentIds": ["agent-uuid-2"],
  "allowedContentWrites": ["ticket.create", "ticket.comment"],
  "allowedDeploymentOperations": [],
  "nextRunAt": "2026-07-02T07:00:00.000Z",
  "createdAt": "2026-07-01T08:00:00.000Z",
  "updatedAt": "2026-07-01T09:00:00.000Z"
}
```

### `agent_task_run.created` / `agent_task_run.completed`

```json
{
  "id": "run-uuid",
  "taskId": "task-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "trigger": "schedule",
  "status": "succeeded",
  "failed": false,
  "scheduledFor": "2026-07-02T07:00:00.000Z",
  "startedAt": "2026-07-02T07:00:02.000Z",
  "finishedAt": "2026-07-02T07:04:10.000Z"
}
```

`agent_task_run.created` trägt `status` `running` und `finishedAt` `null`.

### `agent_handoff.created` / `agent_handoff.completed` / `agent_handoff.delivery_failed`

```json
{
  "id": "handoff-uuid",
  "clientId": "client-uuid",
  "sourceAgentId": "agent-uuid",
  "targetAgentId": "agent-uuid-2",
  "sourceChatId": null,
  "targetChatId": "chat-session-uuid",
  "sourceTaskId": "task-uuid",
  "sourceTaskRunId": "run-uuid",
  "parentHandoffId": null,
  "depth": 1,
  "status": "completed",
  "deliveryAttempts": 1,
  "delivered": false,
  "deliveryFailed": true,
  "startedAt": "2026-07-02T07:01:00.000Z",
  "finishedAt": "2026-07-02T07:03:00.000Z",
  "deliveredAt": null,
  "createdAt": "2026-07-02T07:00:50.000Z"
}
```

Übergaben aus einem Chat tragen `sourceChatId` und keine Aufgaben-IDs. Bei `agent_handoff.created` ist `status` gleich `pending`.

### `ticket_automation_run.created` / `ticket_automation_run.completed`

```json
{
  "id": "run-uuid",
  "ticketId": "ticket-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "status": "failed",
  "phase": "verify",
  "failureCode": "verify_command_failed",
  "cancellationReason": null,
  "branchName": "automation/4f1c2a9b",
  "baseBranch": "main",
  "iterationCount": 3,
  "verificationPassed": false,
  "startedAt": "2026-07-01T10:00:00.000Z",
  "finishedAt": "2026-07-01T10:20:00.000Z"
}
```

### `agent.created` / `agent.updated` / `agent.deleted` / `agent.started` / `agent.stopped` / `agent.restarted`

```json
{
  "id": "agent-uuid",
  "clientId": "client-uuid",
  "name": "build-agent",
  "description": "Builds the frontend",
  "agentType": "opencode",
  "isolationLevel": "sandboxed",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-01T10:00:00.000Z"
}
```

`agent.deleted` trägt `id` und `clientId`. Die übrigen Felder sind `null`. `agent.started`, `agent.stopped` und `agent.restarted` verwenden dieselbe Payload.

### `agent.autonomy_updated`

```json
{
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "enabled": true,
  "changed": ["enabled", "maxIterations"],
  "updatedByUserId": "user-uuid"
}
```

`changed` enthält die Namen der Einstellungen, die sich gegenüber dem vorherigen Speichern unterscheiden (`enabled`, `preImproveTicket`, `maxRuntimeMs`, `maxIterations`, `tokenBudgetLimit`); beim ersten Speichern werden alle aufgeführt.

### `connection.created` / `connection.updated` / `connection.deleted` / `connection.test_failed`

```json
{
  "id": "connection-uuid",
  "kind": "deployment",
  "provider": "github",
  "lastTestStatus": "failed",
  "lastTestedAt": "2026-12-01T10:00:00.000Z"
}
```

`kind` ist `deployment` oder `atlassian` (dann ist `provider` gleich `atlassian`). `lastTestStatus` ist `untested`, `ok` oder `failed`.

### `import_config.created` / `import_config.updated` / `import_config.deleted` / `import_config.run_completed` / `import_config.run_failed`

```json
{
  "id": "import-config-uuid",
  "connectionId": "connection-uuid",
  "provider": "atlassian",
  "importKind": "jira",
  "clientId": "client-uuid",
  "enabled": true,
  "lastRunAt": "2026-12-01T10:00:00.000Z",
  "hasError": false
}
```

`importKind` ist `jira` oder `confluence`.

### `chat_plan.created` / `chat_plan.updated` / `chat_plan.executed` / `chat_plan.failed` / `chat_plan.canceled`

```json
{
  "id": "plan-uuid",
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "chatId": "chat-session-uuid",
  "status": "executed",
  "phase": "ready",
  "failureCode": null,
  "createdByUserId": "user-uuid",
  "startedAt": "2026-12-01T10:00:00.000Z",
  "finishedAt": "2026-12-01T10:20:00.000Z"
}
```

`status` ist der gespeicherte Planstatus (`pending`, `exploring`, `ready`, `refining`, `executing`, `executed`, `failed`, `cancelled`). Der Ereignisname verwendet die Schreibweise der Konvention, `canceled`; der Statuswert behält `cancelled`.

### `graph.build_failed`

```json
{ "clientId": "client-uuid", "scope": "workspace", "failedAt": "2026-12-01T10:00:00.000Z" }
```

### `knowledge_relation.created` / `knowledge_relation.deleted`

```json
{
  "id": "relation-uuid",
  "clientId": "client-uuid",
  "sourceType": "page",
  "sourceId": "page-uuid",
  "targetType": "ticket",
  "targetId": "4f1c..."
}
```

`targetId` ist bei Zielen vom Typ `page` / `folder` die Knoten-ID und bei Zielen vom Typ `ticket` der Ticket-SHA.

### `setting.updated` / `setting.deleted`

```json
{
  "key": "gitToken",
  "category": null,
  "layer": "workspace",
  "clientId": "client-uuid",
  "isSecret": true,
  "updatedByUserId": "user-uuid"
}
```

Instanzeinstellungen (`layer: "instance"`) tragen ihre `category` und keine `clientId`.

### `client.deprovision_failed`

```json
{ "clientId": "client-uuid", "providerType": "hetzner", "serverId": "12345678", "reason": "delete_failed" }
```

### `user.updated` (Sperren, Entsperren, Zurücksetzen des Authenticators)

```json
{ "id": "user-uuid", "role": "user", "changed": ["locked"], "updatedAt": "2026-12-01T10:00:00.000Z" }
```

### `knowledge_node.created` / `knowledge_node.updated` / `knowledge_node.deleted`

```json
{
  "id": "node-uuid",
  "clientId": "client-uuid",
  "nodeType": "page",
  "title": "Deploy runbook",
  "parentId": "folder-uuid",
  "sortOrder": 2,
  "longSha": "4f1c...",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

`nodeType` ist `folder` oder `page`. Wenn Sie den Inhalt einer Seite benötigen, rufen Sie sie über die Wissens-API ab (`knowledge:read`).

### `attachment.created` / `attachment.deleted`

```json
{
  "id": "attachment-uuid",
  "clientId": "client-uuid",
  "ownerType": "ticket",
  "ownerId": "ticket-uuid",
  "fileName": "trace.log",
  "contentType": "text/plain",
  "byteSize": 2048,
  "contentSha256": "9f86d0...",
  "createdByUserId": "user-uuid",
  "createdAt": "2026-07-01T10:00:00.000Z"
}
```

### `chat_message.created`

```json
{
  "agentId": "agent-uuid",
  "direction": "incoming",
  "source": "user",
  "message": "Hello agent",
  "userId": "user-uuid",
  "chatId": "chat-session-uuid"
}
```

`direction` ist `incoming` oder `outgoing`. `source` ist `user` oder `agent`. `chatId` ist die für Benutzer sichtbare Chat-Sitzung, sofern die Nachricht einer zugeordnet ist (kann bei manchen Abläufen null sein).

### `chat_session.created` / `chat_session.updated` / `chat_session.deleted`

```json
{
  "id": "chat-session-uuid",
  "agentId": "agent-uuid",
  "title": "Investigation",
  "kind": "user",
  "lastMessageAt": "2026-07-01T11:00:00.000Z",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-01T11:00:00.000Z"
}
```

`kind` ist `primary`, `user` oder `handoff` (der Chat, in dem eine Agentenübergabe läuft). Löschereignisse enthalten immer `id` und `agentId`; andere Felder können null sein, wenn nur Kennungen verfügbar sind.

### `message_filter.triggered`

```json
{
  "agentId": "agent-uuid",
  "direction": "incoming",
  "status": "dropped",
  "filterType": "regex",
  "filterDisplayName": "Secrets",
  "reason": "Matched secret pattern",
  "wordCount": 3,
  "charCount": 11,
  "userId": "user-uuid",
  "messagePreview": "..."
}
```

`status` ist `dropped` oder `filtered`; der Regelname steht in `filterDisplayName`.

### `agent_config.updated`

```json
{
  "layer": "workspace",
  "clientId": "client-uuid",
  "agentId": null,
  "changedRoots": ["egress", "message_filters"],
  "securityRootsChanged": ["egress", "message_filters"],
  "locksChanged": false,
  "secretKeysChanged": [],
  "changedFiles": [],
  "updatedByUserId": "user-uuid"
}
```

Werte sind nie enthalten, nur die geänderten Wurzelschlüssel. Speichervorgänge der globalen Ebene tragen keine `clientId` und werden instanzweit zugestellt. Änderungen an Ebenendateien tragen die Dateipfade in `changedFiles` (nie Inhalte) und kein `updatedByUserId`. MCP-Autorisierungen einer Umgebung führen `mcp:<server>` in `secretKeysChanged` auf, nie das Token.

### `agent_config.sync_failed`

```json
{
  "clientId": "client-uuid",
  "agentId": "agent-uuid",
  "revision": "9f86d0...",
  "target": "config",
  "code": "apply_failed"
}
```

`code` ist `apply_failed`, `egress_policy_not_applied` oder `sync_error` bei `target: "config"` (`revision` ist die gewünschte Konfigurationsrevision) und `emit_failed` bei `target: "files"` (`revision` ist der Hash des Dateiinhalts).

### `egress.blocked` / `egress.observed`

```json
{
  "agentId": "agent-uuid",
  "kind": "web",
  "decision": "blocked",
  "host": "example.org",
  "rule": "not_allowlisted",
  "matchedEntry": null,
  "matchedSource": null,
  "method": "CONNECT",
  "count": 4,
  "firstSeenAt": "2026-07-01T10:00:00.000Z",
  "lastSeenAt": "2026-07-01T10:00:12.000Z",
  "omittedDecisions": 0
}
```

`egress.observed` hat dieselbe Struktur und wird im Modus `monitor` ausgelöst. Siehe [Egress-Filterung](./egress-filtering.md).

### `egress.guard_failed` / `egress.policy_applied` / `egress.policy_failed`

```json
{ "agentId": "agent-uuid", "message": "Egress guard error", "occurredAt": "2026-07-01T10:00:00.000Z" }
```

`egress.guard_failed` verwendet die obige Payload. `egress.policy_applied` und `egress.policy_failed` tragen `{ "agentId", "mode", "revision", "error" }`.

### `isolation.sandbox_available` / `isolation.sandbox_unavailable` / `isolation.sandbox_kvm_available` / `isolation.sandbox_kvm_unavailable` / `isolation.microvm_available` / `isolation.microvm_unavailable` / `isolation.baseline_failed`

```json
{
  "clientId": "client-uuid",
  "clientName": "Production workspace",
  "level": "sandboxed",
  "runtime": "runsc-systrap",
  "previousState": "ready",
  "state": "probe-failed",
  "reasonCode": "E_SHARED_NETNS_FAILED",
  "recommendedLevel": "standard",
  "revision": "sha256:4f1c...",
  "probedAt": "2026-10-15T09:00:00.000Z"
}
```

`level` ist `sandboxed` (`runtime` `runsc-systrap`) bei `isolation.sandbox_available` / `_unavailable`, `sandboxed-kvm` (`runtime` `runsc-kvm`) bei `isolation.sandbox_kvm_available` / `_unavailable`, `microvm` (`runtime` `runc`, der Launcher-Container) bei `isolation.microvm_available` / `_unavailable` und `standard` bei `isolation.baseline_failed` (dann ist `recommendedLevel` gleich `null`). `previousState` ist bei der ersten Beobachtung eines Workspace-Hosts `null`. `reasonCode` ist `null`, wenn die Stufe `ready` ist.

### `agent.isolation_overridden`

```json
{
  "agentId": "agent-uuid",
  "agentName": "build-agent",
  "automaticSelection": "sandboxed",
  "effectiveSelection": "standard",
  "selectedBy": "user-uuid",
  "capabilityRevision": "sha256:4f1c..."
}
```

### `agent.sandbox_creation_failed`

```json
{
  "agentName": "build-agent",
  "isolationLevel": "sandboxed",
  "runtime": "runsc-systrap",
  "error": "The sandboxed (gVisor) container could not be started: ...",
  "occurredAt": "2026-10-15T09:12:00.000Z"
}
```

Bei einer sandboxed-kvm-Umgebung ist `isolationLevel` gleich `sandboxed-kvm`, `runtime` gleich `runsc-kvm`, und `error` beginnt mit `The sandboxed-kvm (gVisor on KVM) container could not be started: ...`. Bei einer microvm-Umgebung ist `isolationLevel` gleich `microvm`, `runtime` gleich `runc`, und `error` beginnt mit `The microvm (KVM microVM) container could not be started: ...`. Eine `agentId` ist nicht enthalten, weil die Umgebung nicht angelegt wurde. `error` wird auf 500 Zeichen gekürzt.

### `environment_variable.created` / `environment_variable.updated` / `environment_variable.deleted`

```json
{
  "id": "env-var-uuid",
  "agentId": "agent-uuid",
  "variable": "API_KEY",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

Löschereignisse können `variable` und Zeitstempel weglassen, wenn nur Kennungen verfügbar sind.

### `provider.notice`

```json
{
  "providerKey": "hetzner",
  "code": "hetzner.quota_low",
  "severity": "warning",
  "clientId": null,
  "params": { "remaining": 2 },
  "defaultMessage": { "en": "Only 2 servers left in the project quota.", "de": "Nur noch 2 Server im Projektkontingent." }
}
```

`clientId` ist `null`, wenn der Hinweis zu keinem Workspace gehört (zum Beispiel während ein neuer Workspace bereitgestellt wird). `params` enthält nur primitive Werte; `defaultMessage` ist optional.

### `provider.notice_resolved`

```json
{
  "providerKey": "hetzner",
  "code": "hetzner.quota_low",
  "clientId": null,
  "resolveKey": "provider:hetzner.quota_low:instance",
  "resolvedCount": 1
}
```

`resolveKey` ist `provider:<code>:<clientId>` (`instance` ohne Workspace); `resolvedCount` ist die Anzahl der gespeicherten Benachrichtigungen (eine je Empfänger), die aufgelöst wurden.

## GET-Endpunkte

Endpunkte mit `GET` erhalten das Ereignis als Query-Parameter. Sie können keine Ereignisse abonnieren, die Benutzerinhalte oder personenbezogene Daten enthalten (`WEBHOOK_SENSITIVE_EVENT_TYPES`):

- Chat und Filter: `chat_message.*`, `chat_session.*`, `chat_plan.*`, `message_filter.triggered`
- Egress: `egress.blocked`, `egress.observed`, `egress.guard_failed`
- Identität: `user.*`, `client_user.*`
- Tickets und Wissen: `ticket.*`, `ticket.comment.created`, `knowledge_node.*`, `attachment.*`
- Agenten: `agent.created`, `agent.updated`, `agent.deleted`, `agent.started`, `agent.stopped`, `agent.restarted`, `agent.session_failed`, `agent.chat_failed`, `agent.permission_denied`, `agent.sandbox_creation_failed`, `environment_variable.*`
- Deployments: `deployment_workflow.*`, `deployment_run.*`
- Geplante Aufgaben (`agent_task.*`, listet die gewährten Operationen auf) und Läufe der Ticket-Automatisierung (`ticket_automation_run.*`, enthält Branch-Namen)
- Einstellungen: `setting.*` (Schlüssel können auf Zugangsdaten hindeuten)
- Konfiguration: `agent_config.updated`, `agent_config.sync_failed`, `agent.autonomy_updated` (handelnder Benutzer, Dateipfade, Namen von MCP-Servern)
- Workspaces und Isolation: `client.*` (Namen, Beschreibungen, Endpoints), `isolation.*` und `agent.isolation_overridden` (Namen von Workspaces und Agenten), `egress.policy_failed` (roher Fehlertext)
- Provider-Hinweise: `provider.notice`, `provider.notice_resolved` (Codes und Texte der Provider)

`chat_message.created`, `ticket.comment.created` und `message_filter.triggered` sind die dokumentierten Ausnahmen von schlanken Payloads: Sie enthalten den Nachrichten- bzw. Kommentartext (`message`, `body`, `messagePreview`) und werden nur per `POST` zugestellt.

Die Migration `RemoveSensitiveEventsFromGetWebhooks1795410000000` hat diese Ereignistypen aus den Abonnements bestehender `GET`-Endpunkte entfernt. Ein Endpunkt, der danach kein abonniertes Ereignis mehr hatte, wurde deaktiviert (`disabledReason` erklärt den Grund); wählen Sie andere Ereignisse oder stellen Sie ihn auf `POST` um, um ihn wieder zu aktivieren.

## Zustellung und Wiederholungen

Zustellungen werden in die BullMQ-Queue `webhooks` eingereiht. Jede Zustellung wird bis zu **3-mal** mit exponentiellem Backoff wiederholt (beginnend bei 5 Sekunden). Jeder Versuch wird mit seiner Versuchsnummer im Zustellverlauf protokolliert. Der Zähler `consecutive_failures` des Endpunkts wird erst erhöht, wenn alle Wiederholungen für ein Ereignis ausgeschöpft sind. Endpunkte werden nach **10** aufeinanderfolgenden fehlgeschlagenen Ereignissen automatisch deaktiviert.

## Aufbewahrung des Zustellprotokolls

Jeder Webhook-Endpunkt führt sein eigenes Zustellprotokoll. Die Aufbewahrung wird **pro Endpunkt** in zwei Phasen durchgesetzt:

1. **Nach Alter:** Zustellzeilen, die älter als das konfigurierte Aufbewahrungsfenster sind, werden gelöscht.
2. **Nach Anzahl:** Hat der Endpunkt danach noch mehr Zeilen als das konfigurierte Maximum, werden die ältesten überzähligen Einträge gelöscht (die neuesten bleiben erhalten).

| Einstellung          | Feld am Endpunkt           | Plattform-Standard                              |
| -------------------- | -------------------------- | ----------------------------------------------- |
| Aufbewahrungsfenster | `deliveryLogRetentionDays` | `WEBHOOK_DELIVERY_LOG_RETENTION_DAYS` (30 Tage) |
| Maximale Einträge    | `deliveryLogMaxEntries`    | `WEBHOOK_DELIVERY_LOG_MAX_ENTRIES` (500)        |

Setzen Sie eines der Felder beim Aktualisieren auf `null`, um zu den Plattform-Standards zurückzukehren. Lassen Sie beim Anlegen beide weg, um sofort die Standards zu verwenden.

Die Bereinigung läuft nach jeder Zustellung, bei Änderungen der Aufbewahrungseinstellungen und im stündlichen Hintergrundjob `webhook-delivery-retention.coordinator` (`WEBHOOK_DELIVERY_RETENTION_INTERVAL_MS`).

## Löschen von Endpunkten

Das Löschen eines Webhook-Endpunkts entfernt sofort alle zugehörigen Zustellprotokolle (Bereinigung auf Anwendungsebene plus `ON DELETE CASCADE` in der Datenbank). Zustelljobs, die erst nach dem Löschen abgeschlossen werden, speichern kein Zustellprotokoll, statt verwaiste Zeilen anzulegen.
