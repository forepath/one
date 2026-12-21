<!-- nav: Benachrichtigungen -->

# Benachrichtigungen

So teilt Ihnen die Agentenkonsole mit, was passiert ist: kurze Toasts für jedes Ergebnis und Ereignis und eine Benachrichtigungszentrale, die Ereignisse des Servers 30 Tage lang aufbewahrt.

## Toasts und Benachrichtigungszentrale

- **Toasts** erscheinen oben rechts unter der oberen Leiste. Erfolge schließen sich nach 5 Sekunden, Infos nach 7, Warnungen nach 10; Fehler bleiben, bis Sie sie schließen. Zeigen oder Fokussieren hält den Countdown an. Höchstens vier Toasts sind gleichzeitig sichtbar, weitere warten. Ein Toast mit Ziel hat eine Schaltfläche **Öffnen**.
- **Benachrichtigungszentrale**: Die Glocke in der oberen Leiste (`bi-bell`) zeigt die Zahl der ungelesenen Benachrichtigungen und öffnet rechts eine Seitenleiste mit allem, was dieser Tab als Toast gezeigt hat, das Neueste zuerst. Suche, ein Filter nach Art (Fehler, Warnungen, Erfolge, Info) und **Nur ungelesene** grenzen die Liste ein; Einträge lassen sich öffnen, entfernen, als gelesen markieren oder leeren.
- **Ereignisse des Servers werden pro Benutzer gespeichert**: Jedes Ereignis vom Server (siehe [Live-Ereignisse](#live-ereignisse)) bleibt 30 Tage erhalten, höchstens 500 pro Benutzer (ältere entfallen). Ereignisse, die Sie verpasst haben, während Sie abgemeldet waren, erscheinen nach der nächsten Anmeldung. Gelesene, entfernte und geleerte Einträge werden live über alle Ihre Tabs und Geräte abgeglichen.
- **Eigene Rückmeldungen bleiben im Tab**: Toasts zu Ihren eigenen Aktionen in der Konsole (zum Beispiel "Workspace gespeichert" oder ein fehlgeschlagenes Speichern) liegen nur im Arbeitsspeicher des aktuellen Tabs. Neuladen, Abmelden oder Schließen des Tabs leert sie; andere Tabs führen ihre eigenen. Gleiche Benachrichtigungen innerhalb von 10 Sekunden werden zu einem Eintrag mit Zähler zusammengefasst.
- Benachrichtigungszentrale, Aufgaben ([Aufgabenzentrale](./action-center.md)) und andere Seitenleisten rechts teilen sich den Platz: Die zuletzt geöffnete schließt die andere.
- Meldungen direkt auf der Seite bleiben dort, wo sie einen Zustand beschreiben (eine Seite konnte nicht laden, eine unterbrochene Verbindung, ein einmalig angezeigtes Geheimnis), und neben Formularen oder Dialogen, die Sie gerade ausfüllen.

## Desktop-Benachrichtigungen

Der Schalter **Desktop-Benachrichtigungen** unten in der Benachrichtigungszentrale aktiviert Systembenachrichtigungen für Warnungen und Fehler des Servers, solange der Tab im Hintergrund ist oder das Fenster keinen Fokus hat. Beim Einschalten fragt der Browser nach der Erlaubnis; sind Benachrichtigungen für die Seite blockiert, erklärt der Schalter, wie Sie sie erlauben. Die Einstellung gilt für den aktuellen Tab. In der Desktop-App holt ein Klick auf eine Systembenachrichtigung das Fenster nach vorn und öffnet das Ziel.

## Live-Ereignisse

Neben den Rückmeldungen der Konsole selbst sendet der Agent-Controller Ereignisse über den Socket.IO-Namespace `socket/notifications` (siehe [WebSocket-Kommunikation](./websocket-communication.md)). Mitglieder eines Workspaces erhalten dessen Ereignisse; Admins und Manager erhalten die Ereignisse aller Workspaces und die Plattformereignisse.

| Ereignis                                                                        | Anzeige                                                                    | Empfänger                                |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| `chat_plan.executed` / `chat_plan.failed`                                       | Erfolg / Fehler                                                            | Wer den Plan erstellt hat                |
| `deployment_run.completed`                                                      | Erfolg, Fehler (fehlgeschlagen, Zeitüberschreitung), Warnung (abgebrochen) | Wer den Lauf gestartet hat               |
| `agent_task_run.completed`                                                      | Fehler (fehlgeschlagen), Erfolg (manuelle Läufe)                           | Workspace-Mitglieder, Admins und Manager |
| `ticket_automation_run.completed`                                               | Erfolg, Fehler, Warnung (eskaliert)                                        | Workspace-Mitglieder, Admins und Manager |
| `agent_handoff.delivery_failed`                                                 | Fehler                                                                     | Workspace-Mitglieder, Admins und Manager |
| `egress.blocked`                                                                | Warnung (höchstens 3 je 10 Minuten und Umgebung)                           | Workspace-Mitglieder, Admins und Manager |
| `egress.guard_failed`, `egress.policy_failed`                                   | Fehler                                                                     | Workspace-Mitglieder, Admins und Manager |
| `egress.policy_applied` nach einer fehlgeschlagenen Richtlinie                  | Erfolg                                                                     | Workspace-Mitglieder, Admins und Manager |
| `agent.session_failed`, `agent.sandbox_creation_failed`                         | Fehler                                                                     | Workspace-Mitglieder, Admins und Manager |
| `agent_config.sync_failed`, `graph.build_failed`                                | Fehler / Warnung                                                           | Workspace-Mitglieder, Admins und Manager |
| `import_config.run_failed` / wieder erfolgreiches `import_config.run_completed` | Fehler (höchstens stündlich) / Erfolg                                      | Admins und Manager                       |
| `isolation.*_unavailable`, `isolation.baseline_failed`                          | Warnung / Fehler                                                           | Admins und Manager                       |
| `isolation.*_available` nach `isolation.*_unavailable`                          | Erfolg                                                                     | Admins und Manager                       |
| `client.deprovision_failed`, `connection.test_failed`                           | Fehler                                                                     | Admins und Manager                       |
| `provider.notice`                                                               | Wie vom Provider gesendet                                                  | Workspace-Mitglieder, Admins und Manager |
| Neue Chatnachricht in einer anderen Umgebung                                    | Info mit Link zum Chat                                                     | Die angemeldete Person                   |

Ereignisse enthalten nur IDs, Namen, Status und Zahlen (keine Prompts, Chatinhalte, URLs oder Fehlertexte). Jedes Ereignis wird einmal gespeichert, mit einem Eintrag pro Empfänger (bestimmt beim Veröffentlichen: Wer erst später Zugriff erhält, bekommt keine früheren Ereignisse); [Webhooks](./webhooks.md), E-Mails und die Aufgabenzentrale behalten ihre eigene Zustellung.

## Auflösung

Problem-Benachrichtigungen bleiben offen, bis ihre Ursache behoben ist. Dann wird die gespeicherte Benachrichtigung für alle Empfänger als **Behoben** (und gelesen) markiert, live in allen offenen Tabs, und die Konsole zeigt sie abgeschwächt mit dem Hinweis "Behoben". Eine Erfolgsmeldung "wieder in Ordnung" wird nur gesendet, wenn etwas offen war; wiederholte Erfolge bleiben still.

| Problem                                                                | Aufgelöst durch                                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `isolation.sandbox_unavailable` (auch `_kvm_`, `microvm_`)             | Das passende `isolation.*_available` desselben Workspaces                      |
| `import_config.run_failed`                                             | Den nächsten erfolgreichen Lauf derselben Importkonfiguration                  |
| `egress.policy_failed`                                                 | Die nächste angewendete Richtlinie derselben Umgebung                          |
| `agent_task_run.completed` (fehlgeschlagen)                            | Den nächsten erfolgreichen Lauf derselben Aufgabe                              |
| `deployment_run.completed` (fehlgeschlagen, Zeitüberschreitung)        | Den nächsten erfolgreichen Lauf derselben Pipeline                             |
| `ticket_automation_run.completed` (fehlgeschlagen, Zeitüberschreitung) | Den nächsten erfolgreichen Automationslauf am selben Ticket                    |
| `provider.notice` (Warnung, Fehler)                                    | `notify.resolve` des Providers (siehe [Provider-Hinweise](#provider-hinweise)) |

## Verlaufs-API

Die Benachrichtigungszentrale lädt den gespeicherten Verlauf über REST (Präfix `/api`). Die Endpunkte wirken immer auf den eigenen Verlauf der angemeldeten Person; jede angemeldete Person hat einen. Konsolensitzungen und persönliche Zugriffstoken werden akzeptiert (PAT-Scopes `notifications:read` / `notifications:write`); der statische API-Schlüssel / das Client-Zertifikat wird abgelehnt (403).

| Methode  | Pfad                         | Scope                 | Zweck                                                                                                                        |
| -------- | ---------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/in-app-notifications`      | `notifications:read`  | Neueste zuerst: `?limit=1..200` (Standard 100), `?before=<ISO-Zeit>` für ältere Seiten; `{ items, unreadCount, nextBefore }` |
| `POST`   | `/in-app-notifications/read` | `notifications:write` | Als gelesen markieren: `{ "ids": ["<uuid>", ...] }` (höchstens 500) oder `{ "all": true }`                                   |
| `DELETE` | `/in-app-notifications/:id`  | `notifications:write` | Einen Eintrag entfernen (andere Empfänger behalten ihren)                                                                    |
| `DELETE` | `/in-app-notifications`      | `notifications:write` | Den ganzen Verlauf leeren                                                                                                    |

Jeder Eintrag ist das Ereignis (`id`, `type`, `severity`, `occurredAt`, `params`, `source`, `defaultMessage?`) plus `readAt` (`null`, solange ungelesen) und `resolvedAt` (`null`, solange der Anlass besteht oder das Ereignis kein Problem ist). Änderungen gehen als `notificationState` (`{ action: "read" | "read_all" | "removed" | "cleared" | "resolved", ids? }`, siehe [WebSocket-Kommunikation](./websocket-communication.md)) an alle Sockets der Person.

Die Aufbewahrung wird am Agent-Controller eingestellt (siehe [Umgebungskonfiguration](../deployment/environment-configuration.md)):

| Variable                             | Beschreibung                                                                              | Standard |
| ------------------------------------ | ----------------------------------------------------------------------------------------- | -------- |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | Tage, die eine gespeicherte Benachrichtigung erhalten bleibt (Bereinigung alle 6 Stunden) | `30`     |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | Gespeicherte Benachrichtigungen pro Benutzer; ältere entfallen                            | `500`    |

## Provider-Hinweise

[Dynamische Provider-Plugins](./dynamic-provider-plugins.md) (Provisioning- und Kontextimport-Provider) erhalten in ihrem Aufrufkontext eine optionale `notify`-Funktion:

```typescript
context.notify?.({
  code: 'quota_low', // veröffentlicht als <providerKey>.<code>
  severity: 'warning', // success | info | warning | danger
  params: { remaining: 2 }, // nur einfache Werte
  defaultMessage: { en: 'Only 2 servers left in the project quota.', de: 'Nur noch 2 Server im Projektkontingent.' },
});
```

Der Controller bestimmt die Empfänger (den Workspace des Aufrufs, sonst Admins und Manager), begrenzt Hinweise auf 20 pro Minute je Provider und Workspace und veröffentlicht sie zusätzlich als Webhook-Ereignis `provider.notice`. Die Konsole zeigt die Standardmeldung als reinen Text in der Sprache der Person; Texte werden nie als HTML dargestellt.

Hinweise mit Warnung oder Fehler bleiben offen, bis der Provider sie auflöst (gleicher Code, gleicher Workspace):

```typescript
context.notify?.resolve?.({
  code: 'quota_low',
  recovery: { defaultMessage: { en: 'The project quota is sufficient again.', de: 'Das Projektkontingent reicht wieder.' } },
});
```

Nur wenn ein offener Hinweis aufgelöst wurde, erscheint die optionale Erfolgsmeldung und das Webhook-Ereignis `provider.notice_resolved` wird veröffentlicht.
