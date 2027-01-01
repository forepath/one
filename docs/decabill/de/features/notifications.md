<!-- nav: Benachrichtigungen -->

# Benachrichtigungen

So teilt Ihnen die Abrechnungskonsole mit, was passiert ist: kurze Toasts für jedes Ergebnis und Ereignis und eine Benachrichtigungszentrale, die die Server-Ereignisse Ihres Kontos und die Rückmeldungen des aktuellen Browser-Tabs aufbewahrt.

## Toasts und Benachrichtigungszentrale

- **Toasts** erscheinen oben rechts unter der oberen Leiste. Erfolge schließen sich nach 5 Sekunden, Infos nach 7, Warnungen nach 10; Fehler bleiben, bis Sie sie schließen. Zeigen oder Fokussieren hält den Countdown an. Höchstens vier Toasts sind gleichzeitig sichtbar, weitere warten. Ein Toast mit Ziel (ein Dienst, eine Rechnung, ein Dokument) hat eine Schaltfläche **Öffnen**.
- **Benachrichtigungszentrale**: Die Glocke in der oberen Leiste (`bi-bell`) zeigt die Zahl der ungelesenen Benachrichtigungen und öffnet rechts eine Seitenleiste mit Ihren gespeicherten Server-Ereignissen und allem, was dieser Tab als Toast gezeigt hat, das Neueste zuerst. Suche, ein Filter nach Art (Fehler, Warnungen, Erfolge, Info) und **Nur ungelesene** grenzen die Liste ein; Einträge lassen sich öffnen, entfernen, als gelesen markieren oder leeren.
- **Server-Ereignisse werden pro Person gespeichert**: Jedes Live-Ereignis (siehe unten) wird für jeden Empfänger 30 Tage aufbewahrt, höchstens 500 pro Person. Gelesene, entfernte und geleerte Benachrichtigungen bleiben über alle offenen Tabs und Geräte hinweg synchron, und Ereignisse, die eintrafen, während Sie offline waren, erscheinen nach der nächsten Anmeldung.
- **Rückmeldungen der Konsole bleiben im Tab**: Toasts zu Ihren eigenen Aktionen (eine Rechnung wurde gespeichert, ein Speichern ist fehlgeschlagen) werden nur im Arbeitsspeicher gehalten, bis zu 200 Einträge. Neuladen, Abmelden oder Schließen des Tabs leert sie; andere Tabs führen ihre eigenen Rückmeldungen. Gleiche Benachrichtigungen innerhalb von 10 Sekunden werden zu einem Eintrag mit Zähler zusammengefasst.
- Benachrichtigungszentrale, Warenkorb und Aufgaben ([Aufgabenzentrale](./action-center.md)) teilen sich die rechte Seitenleiste: Die zuletzt geöffnete schließt die anderen.
- Meldungen direkt auf der Seite bleiben dort, wo sie einen Zustand beschreiben (eine Seite konnte nicht laden, ein unvollständiges Rechnungsprofil, ein nicht vorrätiger Artikel, ein einmalig angezeigtes Geheimnis), und neben Formularen oder Dialogen, die Sie gerade ausfüllen.

## Desktop-Benachrichtigungen

Der Schalter **Desktop-Benachrichtigungen** unten in der Benachrichtigungszentrale aktiviert Systembenachrichtigungen für Warnungen und Fehler des Servers, solange der Tab im Hintergrund ist oder das Fenster keinen Fokus hat. Beim Einschalten fragt der Browser nach der Erlaubnis; sind Benachrichtigungen für die Seite blockiert, erklärt der Schalter, wie Sie sie erlauben. Die Einstellung gilt für den aktuellen Tab. In der Desktop-App holt ein Klick auf eine Systembenachrichtigung das Fenster nach vorn und öffnet das Ziel.

## Kundenereignisse für Admins und Manager

Admins und Manager sehen darunter einen zweiten Schalter, **Kundenereignisse**: Er ist standardmäßig aus. Ist er an, erhalten sie zusätzlich die Live-Ereignisse aller Kunden des Mandanten (gefundene Bedrohungen, fehlgeschlagene Bereitstellungen, fehlgeschlagene Zahlungen, ...). Die Wahl wird pro Person gespeichert (`GET` / `PATCH /notification-preferences`, PAT-Scope `employee_profile:admin`) und gilt sofort für alle offenen Tabs. Die Empfänger stehen fest, wenn ein Ereignis gespeichert wird: Wer den Schalter später einschaltet, erhält vergangene Kundenereignisse nicht nachträglich im Verlauf.

## Live-Ereignisse

Neben den Rückmeldungen der Konsole selbst sendet der Billing Manager Ereignisse über den Socket.IO-Namespace `socket/notifications` (siehe [API-Referenz](../api-reference/README.md)). Kunden erhalten die Ereignisse ihrer eigenen Dienste, Rechnungen und Dokumente; Admins und Manager erhalten Betriebsereignisse und, mit eingeschalteten **Kundenereignissen**, die Kundenereignisse.

| Ereignis                                                                                                                                                          | Anzeige                                                                                                   | Empfänger                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `antivirus_threat.detected`                                                                                                                                       | Fehler                                                                                                    | Kunde, Personal (Kundenereignisse)                          |
| `antivirus_scan.completed` / `antivirus_scan.failed`                                                                                                              | Erfolg / Warnung                                                                                          | Kunde, Personal (Kundenereignisse)                          |
| `system_update.completed` / `system_update.failed`                                                                                                                | Erfolg / Fehler                                                                                           | Kunde, Personal (Kundenereignisse)                          |
| `network_change.applied` / `network_change.rolled_back`, `firewall_rule.created` / `.deleted`                                                                     | Erfolg / Warnung, Info                                                                                    | Kunde, Personal (Kundenereignisse)                          |
| `interconnect_peering.requested` / `.accepted` / `.revoked`                                                                                                       | Info                                                                                                      | Netzwerkinhaber (beide Seiten), Personal (Kundenereignisse) |
| `app_installation.installed` / `.updated` / `.uninstalled` / `.failed` / `.taken_down`                                                                            | Erfolg, Erfolg, Info, Fehler, Warnung (failed endet mit dem nächsten erfolgreichen Vorgang)               | Kunde, Personal (Kundenereignisse)                          |
| `app_repository.sync_failed`                                                                                                                                      | Warnung (endet mit dem nächsten erfolgreichen Abruf)                                                      | Personal                                                    |
| `backup.failed` / `backup.overdue`, `backup_restore.completed` / `.failed`, `backup_target.missing`                                                               | Fehler, Warnung, Erfolg, Fehler, Warnung (failed und overdue enden mit dem nächsten erfolgreichen Backup) | Kunde, Personal (Kundenereignisse)                          |
| `alert.triggered` / `alert.resolved`                                                                                                                              | Schweregrad des Alarms, Erfolg (endet mit dem Alarm; still bei Alarmen auf einen Add-on-Hinweis)          | Kunde, Personal (Kundenereignisse)                          |
| `dns_zone.activated`, `dns_zone.expiring` / `.expired` / `.records_left`                                                                                          | Erfolg, Warnung                                                                                           | Kunde, Personal (Kundenereignisse)                          |
| `domain.activated` / `.renewed`, `domain.failed` / `.renewal_failed` / `.expired`, `domain.expiring` / `.verification_required` / `.transfer_out`, `domain.ended` | Erfolg, Fehler, Warnung, Info                                                                             | Kunde, Personal (Kundenereignisse)                          |
| `customer_dns_account.verification_failed`                                                                                                                        | Fehler (endet, sobald das Konto wieder erfolgreich geprüft ist)                                           | Kunde, Personal (Kundenereignisse)                          |
| `customer_cloud_account.locked`, `customer_dns_account.locked`                                                                                                    | Warnung (endet, sobald das Konto entsperrt ist)                                                           | Kunde, Personal (Kundenereignisse)                          |
| `customer_cloud_account.unlocked`, `customer_dns_account.unlocked`                                                                                                | Erfolg                                                                                                    | Kunde, Personal (Kundenereignisse)                          |
| `addon.activated`, `addon.deactivated`, `addon.provision_failed`, `addon.teardown_failed`                                                                         | Erfolg, Info, Fehler                                                                                      | Kunde, Personal (Kundenereignisse)                          |
| `addon.action_performed` (nur fehlgeschlagene Hintergrundaktionen)                                                                                                | Fehler                                                                                                    | Kunde, Personal (Kundenereignisse)                          |
| `subscription.provisioned` / `.provision_failed`, `subscription.config_changed` / `.config_change_failed`                                                         | Erfolg / Fehler                                                                                           | Kunde, Personal (Kundenereignisse)                          |
| `subscription.service.suspended` / `.unsuspended`                                                                                                                 | Warnung / Erfolg                                                                                          | Kunde, Personal (Kundenereignisse)                          |
| `payment.succeeded` / `payment.failed`, `invoice.issued`, `offer.sent`, `document.completed`                                                                      | Erfolg / Fehler, Info                                                                                     | Kunde, Personal (Kundenereignisse)                          |
| `document.party.invited`                                                                                                                                          | Info (Unterschrift angefordert)                                                                           | Die eingeladene unterzeichnende Person                      |
| `addon.notice`                                                                                                                                                    | Wie vom Add-on gesendet (siehe unten)                                                                     | Kunde, Personal (Kundenereignisse)                          |
| `subscription.service.deletion_failed` / `.deletion_resolved`                                                                                                     | Fehler / Erfolg                                                                                           | Admins und Manager                                          |
| `node_agent.offline` / `.online`, `node_action.failed`                                                                                                            | Warnung / Erfolg, Fehler                                                                                  | Admins und Manager                                          |
| `datev_export.completed` / `.failed`, `datev.debtor_range_exhausted`, `datev.creditor_range_exhausted`                                                            | Erfolg / Fehler                                                                                           | Admins und Manager                                          |
| `accounting.bank_import.failed`, `accounting.financial_account.sync_failed`, `spool_job.failed`                                                                   | Fehler, Warnung                                                                                           | Admins und Manager                                          |
| `search.reindex.failed`, `oss.threshold_exceeded`, `application.dependency_health_changed`, `addon.collection_failed`                                             | Erfolg / Fehler, Warnung                                                                                  | Admins und Manager                                          |

Ereignisse enthalten nur IDs, Namen, Zahlen und Status (keine E-Mail-Adressen, Anschriften, Fehlertexte, Scanpfade oder Protokolle). Jedes Ereignis wird live an die verbundenen Tabs zugestellt und für seine Empfänger gespeichert (siehe [Gespeicherter Verlauf](#gespeicherter-verlauf)); [Webhooks](./webhooks.md), E-Mails (mit ihrem [Benachrichtigungsrouting](./email-notifications.md)) und die Aufgabenzentrale behalten ihre eigene Zustellung.

## Gespeicherter Verlauf

Jedes Konto (auch Kunden) hat einen eigenen Verlauf der Server-Ereignisse. Die Empfänger werden beim Veröffentlichen eines Ereignisses bestimmt: das Konto hinter dem Kundenprofil, die Admins und Manager des Mandanten für Betriebsereignisse und die Admins und Manager mit eingeschalteten **Kundenereignissen** für Kundenereignisse (gesperrte Konten werden übersprungen). Das Ereignis wird einmal gespeichert, mit einem Eintrag pro Empfänger und dessen eigenem Lesestatus.

| Endpunkt                            | Scope                 | Beschreibung                                                                                           |
| ----------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------ |
| `GET /in-app-notifications`         | `notifications:read`  | Neueste zuerst: `{ items, unreadCount, nextBefore }`; `limit` 1 bis 200 (Standard 100), `before` (ISO) |
| `POST /in-app-notifications/read`   | `notifications:write` | Markiert `{ "ids": [...] }` (bis zu 500) oder `{ "all": true }` als gelesen (204)                      |
| `DELETE /in-app-notifications/{id}` | `notifications:write` | Entfernt eine Benachrichtigung aus dem eigenen Verlauf (204); andere Empfänger behalten ihre           |
| `DELETE /in-app-notifications`      | `notifications:write` | Leert den eigenen Verlauf (204)                                                                        |

Die Endpunkte bedienen nur das angemeldete Konto: Konsolensitzungen und persönliche Zugriffstoken mit den obigen Scopes; der statische API-Schlüssel hat kein Konto und erhält `403`. Gespeicherte Problemereignisse enthalten `resolveKey` und `resolvedAt` (siehe [Auflösung](#auflösung)). Jede Änderung wird als `notificationState` (`{ action: 'read' | 'read_all' | 'removed' | 'cleared' | 'resolved', ids? }`) an alle Sockets der Person gesendet, sodass andere Tabs und Geräte sofort folgen.

| Variable                             | Standard | Beschreibung                                                                                 |
| ------------------------------------ | -------- | -------------------------------------------------------------------------------------------- |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | `30`     | Tage, die eine gespeicherte Benachrichtigung aufbewahrt wird (Bereinigung alle 6 Stunden)    |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | `500`    | Gespeicherte Benachrichtigungen pro Person; die ältesten entfallen, wenn eine neue eintrifft |

## Auflösung

Problemereignisse bleiben kein aktuelles Problem, sobald ihre Ursache behoben ist. Trifft das passende Entwarnungsereignis ein, werden die gespeicherten Problembenachrichtigungen desselben Ziels für alle Empfänger als **behoben** (und gelesen) markiert; offene Tabs folgen sofort (`notificationState` mit Aktion `resolved`). Die Benachrichtigungszentrale zeigt behobene Einträge abgeschwächt mit dem Hinweis **Behoben**; das Entwarnungsereignis selbst erscheint wie gewohnt.

| Problem                                                           | Behoben durch                                                                                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `antivirus_threat.detected`                                       | Auf der Leistung sind keine offenen Funde mehr (Funde behandelt oder ein sauberer vollständiger Scan)                      |
| `subscription.service.suspended`                                  | `subscription.service.unsuspended` derselben Leistung                                                                      |
| `subscription.provision_failed`                                   | `subscription.provisioned` desselben Abonnements                                                                           |
| `subscription.config_change_failed`                               | `subscription.config_changed` desselben Abonnements                                                                        |
| `addon.provision_failed`                                          | `addon.activated` desselben Add-ons und Abonnements                                                                        |
| `payment.failed`                                                  | `payment.succeeded` derselben Rechnung                                                                                     |
| `customer_dns_account.verification_failed`                        | `customer_dns_account.verified` desselben Kontos                                                                           |
| `customer_cloud_account.locked`                                   | `customer_cloud_account.unlocked` desselben Kontos                                                                         |
| `customer_dns_account.locked`                                     | `customer_dns_account.unlocked` desselben Kontos                                                                           |
| `subscription.service.deletion_failed`                            | `subscription.service.deletion_resolved` desselben Dienstes                                                                |
| `node_agent.offline`                                              | `node_agent.online` desselben Node-Agents                                                                                  |
| `system_update.failed`                                            | Eine später abgeschlossene Aufgabe derselben Aktion und Leistung (eine Installation beendet kein fehlgeschlagenes Upgrade) |
| Add-on-Hinweise mit Schweregrad Warnung oder Fehler (siehe unten) | Das Add-on meldet den Zustand für dieselbe Leistung als beendet                                                            |

Ein Problem, das erst gespeichert wird, nachdem seine Ursache bereits als behoben gemeldet wurde (beide Ereignisse treffen fast gleichzeitig ein), wird sofort als behoben gespeichert. Der Bedrohungszustand folgt den Scanergebnissen, die der Server meldet: Ein sauberer vollständiger Scan beendet ihn.

Zustände ohne eigenes Entwarnungsereignis senden beim Ende einen kurzen Entwarnungshinweis (Erfolg): „Auf diesem Server sind keine offenen Bedrohungen mehr vorhanden.“, „Der residente Virenscanner (clamd) läuft wieder.“, „Die Virensignaturen sind wieder aktuell.“, „Es stehen keine Sicherheitsupdates mehr aus.“ und „Der Server muss nicht mehr neu gestartet werden.“. War keine Problembenachrichtigung offen, wird nichts gesendet.

Solange ein Zustand andauert, finden Admins und Manager die betroffenen Leistungen zusätzlich bei den To-dos des [Action Centers](./action-center.md) (offene Bedrohungen, gestoppter Virenscanner, veraltete Signaturen, Neustart erforderlich, ausstehende Sicherheitsupdates, unterbrochene Interconnect-Verbindungen); diese Einträge verschwinden von selbst, sobald der Zustand vorbei ist.

## Add-on-Hinweise

Add-ons und Provider melden Befunde, ohne Empfänger zu wählen. Die integrierten Add-ons senden diese Hinweise, wenn sich ein Zustand ändert:

| Code                                      | Anzeige | Wann                                                                                                 |
| ----------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `update_manager.security_updates_pending` | Warnung | Sicherheitsupdates sind verfügbar geworden (mit Anzahl)                                              |
| `update_manager.reboot_required`          | Warnung | Der Server braucht nach Updates einen Neustart                                                       |
| `antivirus.daemon_inactive`               | Fehler  | Der ClamAV-Daemon wurde beendet (Daemon-Modus)                                                       |
| `antivirus.signatures_outdated`           | Warnung | Die Virensignaturen sind älter als 3 Tage                                                            |
| `interconnect.join_failed`                | Fehler  | Der Server konnte seinem Interconnect-Netzwerk nicht beitreten                                       |
| `interconnect.link_down`                  | Warnung | Eine Interconnect-Verbindung des Servers ist unterbrochen (endet, wenn alle Verbindungen aktiv sind) |
| `interconnect.wireguard_unavailable`      | Warnung | WireGuard ist auf dem Server nicht verfügbar (Kernelmodul, z. B. RHEL-84185)                         |

Module [dynamischer Provider-Plugins](./dynamic-provider-plugins.md) (Add-on-, Provider-, Integrated-Stack- und Skriptmodule) erhalten in ihren Lifecycle-, Job-, Zähler- und Metrikkontexten eine optionale `notify`-Funktion; integrierte Contributor injizieren `BillingNotificationSink`:

```typescript
context.notify?.({
  code: 'backup.failed', // <Modulschlüssel mit "_" statt "-">.<Code>
  severity: 'danger', // success | info | warning | danger
  params: { attempts: 3 }, // nur einfache Werte
  subscriptionId, // oder itemId: der Kern ermittelt den Kunden
  defaultMessage: { en: 'The nightly backup failed.', de: 'Die nächtliche Sicherung ist fehlgeschlagen.' },
});
```

Der Kern bestimmt die Empfänger über das Abonnement oder die Position (Hinweise ohne Ziel gehen an Admins und Manager), begrenzt Hinweise auf 20 pro Minute je Modul und Position und veröffentlicht jeden zugestellten Hinweis zusätzlich als Webhook-Ereignis `addon.notice`. Die Konsole zeigt die Standardmeldung als reinen Text in der Sprache der Person; Texte werden nie als HTML dargestellt.

Hinweise mit Schweregrad Warnung oder Fehler bleiben ein aktuelles Problem, bis das Modul den Zustand mit demselben Code und Ziel als beendet meldet. Dafür bietet die Funktion `resolve` (im Typ optional: vorher prüfen):

```typescript
context.notify?.resolve?.({
  code: 'backup.failed', // der Code des ursprünglichen Hinweises
  subscriptionId, // oder itemId: dasselbe Ziel wie beim Hinweis
  recovery: { defaultMessage: { en: 'The nightly backup ran again.', de: 'Die nächtliche Sicherung lief wieder.' } },
});
```

Offene Hinweise dieses Codes und Ziels werden für alle Empfänger als behoben markiert, und das Webhook-Ereignis `addon.notice_resolved` wird veröffentlicht. Mit `recovery` geht zusätzlich ein Erfolgshinweis `<code>.resolved` (z. B. `backup.failed.resolved`) an dieselben Empfänger. Beides geschieht nur, wenn ein Hinweis offen war. Die integrierten Add-ons beenden ihre Hinweise auf diese Weise (`antivirus.daemon_inactive`, `antivirus.signatures_outdated`, `update_manager.security_updates_pending`, `update_manager.reboot_required`).

Hinweise von Container und Netzwerk:

| Hinweis                                                                                                                                                              | Schweregrad |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `container_manager.swarm_started`, `container_manager.swarm_recovered`                                                                                               | Erfolg      |
| `container_manager.swarm_node_problem`, `container_manager.swarm_stack_failed`, `container_manager.swarm_majority_at_risk`, `container_manager.swarm_volume_waiting` | Warnung     |
| `container_manager.swarm_unreachable`, `container_manager.swarm_volume_missing`, `container_manager.swarm_volume_outdated`                                           | Fehler      |
| `network_manager.ips_inactive`                                                                                                                                       | Fehler      |
| `network_manager.ips_setup_failed`, `network_manager.preset_failed`                                                                                                  | Warnung     |

Auf alle außer dem ersten folgt ein Entwarnungshinweis (`<code>.resolved`). Nachrichten der [Alarme](./alerts.md) nutzen nicht das Benachrichtigungs-Routing des Kunden, sondern gehen an die Alarmkanäle.
