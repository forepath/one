<!-- nav: Aufgabenzentrale -->

# Aufgabenzentrale

Die Aufgabenliste der Agentenkonsole für Admins und Manager: Sie sammelt automatisch alle offenen nächsten Schritte aus den Workspaces (Freigaben, auf die Agenten warten, fehlgeschlagene Automatisierungen, defekte Integrationen, abzuschließende Einrichtung) und aktualisiert sie live.

## Übersicht

Eine Glühbirne in der oberen Leiste (`bi-lightbulb`) zeigt die Zahl der offenen Aufgaben als Badge. Sie öffnet die Aufgabenzentrale, eine Seitenleiste rechts unterhalb der oberen Leiste:

- Ab 1200 px Breite ist sie neben dem Inhalt **angedockt**, auf schmaleren Bildschirmen liegt sie **über** dem Inhalt. Sie verdeckt nie die obere Leiste und ist nie breiter als der Inhaltsbereich (die Navigationsleiste bleibt sichtbar). Ob sie geöffnet ist, merkt sich der Browser.
- **Empfohlene nächste Schritte** (hervorgehoben) stehen oben, z. B. den ersten Workspace verbinden oder den E-Mail-Versand einrichten.
- Darunter folgen die **Aufgaben pro Bereich** (Workspaces, Tickets, Agenten-Automatisierung, Deployments, Integrationen, Plattform). Jeder Typ bildet eine Zeile der Liste, abgetrennt durch einen Rahmen; mehrere Datensätze desselben Typs werden in dieser Zeile mit ihrer Anzahl zusammengefasst, **Liste anzeigen** klappt sie auf (bis zu 25 Datensätze).
- Eine Aufgabe führt zur passenden Seite im richtigen Workspace (z. B. öffnet `/tickets/<workspace>?openTicketId=<ticket>` das Ticket). Wenn Sie eine Aufgabe wählen, wechselt die Konsole in den Modus der Zielseite; Admins und Manager können die Aufgabenzentrale daher auch im Benutzermodus nutzen.
- Die Liste aktualisiert sich live, ohne dass Sie neu laden müssen. Die Glühbirne (oder Escape) schließt das Panel wieder; auf Smartphones schließt es sich auch, nachdem Sie eine Aufgabe gewählt haben.

Glühbirne und Seitenleiste sehen Admins und Manager in beiden Konsolenmodi, normale Benutzer nie.

## Aufgaben

| Bereich                 | Typ                                     | Bedingung                                                                                                                                | Wer    |
| ----------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Einrichtung             | `agenstra.setup.first_workspace`        | Es ist kein Workspace registriert                                                                                                        | alle   |
| Einrichtung             | `platform.setup.email`                  | `SMTP_HOST` ist leer: Es werden keine E-Mails versendet                                                                                  | Admins |
| Workspaces              | `agenstra.workspaces.isolation_failed`  | Die Standard-Container-Isolation eines Workspace-Hosts ist `unsupported`, `installation-failed` oder `probe-failed`                      | alle   |
| Workspaces              | `agenstra.agents.config_sync_failed`    | Die OpenCode-Konfiguration oder die Dateien einer Ebene konnten nicht mit einem Agenten synchronisiert werden                            | alle   |
| Workspaces              | `agenstra.workspaces.graph_failed`      | Der letzte Build des Workspace-Graphen ist fehlgeschlagen                                                                                | alle   |
| Tickets                 | `agenstra.tickets.automation_approval`  | Offene Tickets, die für autonomes Arbeiten infrage kommen und eine Freigabe benötigen                                                    | alle   |
| Tickets                 | `agenstra.tickets.automation_attention` | Der letzte autonome Lauf (letzte 14 Tage) eines offenen Tickets ist fehlgeschlagen, hat das Zeitlimit überschritten oder wurde eskaliert | alle   |
| Agenten-Automatisierung | `agenstra.tasks.approval_pending`       | Geplante Aufgaben, die Agenten angelegt bzw. geändert haben und die auf eine Freigabe warten                                             | alle   |
| Agenten-Automatisierung | `agenstra.tasks.run_failed`             | Aktivierte, freigegebene Aufgaben, deren letzter Lauf fehlgeschlagen ist                                                                 | alle   |
| Agenten-Automatisierung | `agenstra.handoffs.failed`              | Übergaben der letzten 14 Tage, die fehlgeschlagen sind oder deren Antwort nicht zugestellt werden konnte                                 | alle   |
| Deployments             | `agenstra.deployments.approval_pending` | Deployment-Workflows, die auf eine Freigabe warten                                                                                       | alle   |
| Deployments             | `agenstra.deployments.run_failed`       | Aktivierte Workflows, deren letzter Lauf (letzte 14 Tage) fehlgeschlagen ist oder das Zeitlimit überschritten hat                        | alle   |
| Integrationen           | `agenstra.connections.test_failed`      | Deployment- oder Atlassian-Verbindungen, deren letzter Test fehlgeschlagen ist                                                           | alle   |
| Integrationen           | `agenstra.imports.failed`               | Aktivierte Jira- bzw. Confluence-Importe, die einen Fehler melden                                                                        | alle   |
| Plattform               | `platform.updates.available`            | Ein neueres Release oder veraltete Instanzen (siehe [Anwendungsupdates](./application-updates.md))                                       | alle   |
| Plattform               | `platform.webhooks.failing`             | Webhook-Endpunkte mit aufeinanderfolgenden Fehlern oder danach deaktivierte Endpunkte                                                    | alle   |
| Plattform               | `platform.email.delivery_failed`        | E-Mails der letzten 7 Tage, deren Zustellung endgültig fehlgeschlagen ist                                                                | alle   |

„Wer“: **alle** = Admins und Manager; **Admins** = nur Admins, weil sich die Lösung auf der Seite der Systemeinstellungen befindet, die nur Admins sehen.

## Stummschalten

Über das Glockenmenü einer Zeile oder eines Datensatzes schalten Sie diese stumm:

- **Für mich stummschalten**, **1 Tag schlummern**, **1 Woche schlummern**: nur für den aktuellen Benutzer (Admins und Manager).
- **Für alle stummschalten**: blendet den Eintrag für alle Admins und Manager aus (nur Admins).

Eine Stummschaltung gilt entweder für einen ganzen Typ oder für einen einzelnen Datensatz. Stummgeschaltete Aufgaben zählen nicht im Badge mit. Der Tab **Stummgeschaltet** listet die Stummschaltungen, die für Sie gelten; Ihre eigenen können Sie aufheben, Admins zusätzlich die für alle. Grenzen: 300 persönliche Stummschaltungen pro Benutzer und 2.000 Stummschaltungen für alle.

## Live-Aktualisierung

Solange ein Admin oder Manager angemeldet ist, hält die Konsole eine Socket.IO-Verbindung zu `socket/action-center` (`ACTION_CENTER_WEBSOCKET_NAMESPACE`). Der Controller berechnet die Aufgaben neu und sendet jedem verbundenen Betrachter eine Ansicht, aber nur, wenn sich dessen Ansicht geändert hat:

- direkt nach jedem erfolgreichen ändernden REST-Request, entprellt über `ACTION_CENTER_RECOMPUTE_DEBOUNCE_MS` (Standard 400 ms)
- direkt nach veröffentlichten Webhook-Ereignissen, die Aufgaben ändern können, auch aus Queue-Workern (Automatisierungsläufe, Isolationsprüfungen, Konfigurationssynchronisation)
- über Prozesse und Replikate hinweg: Änderungen schreiben eine Revision in Valkey, die alle `ACTION_CENTER_REVISION_POLL_INTERVAL_MS` (Standard 2 s) abgefragt wird
- eine vollständige Aktualisierung alle `ACTION_CENTER_REFRESH_INTERVAL_MS` (Standard 60 s) für Bedingungen ohne Ereignis

Verbundene Sitzungen werden alle `ACTION_CENTER_SESSION_REVALIDATE_INTERVAL_MS` (Standard 60 s) erneut geprüft und getrennt, wenn die Sitzung abgelaufen ist, widerrufen oder gesperrt wurde oder der Benutzer nicht mehr Admin oder Manager ist. Kann der Socket keine Verbindung aufbauen, lädt die Konsole die Ansicht ersatzweise alle 30 s per REST.

## Zugriff

- Konsole: Admins und Manager (`canAccessUserManager`), Authentifizierung per users / OIDC / SAML; Konsolensitzungen sehen alle Workspaces.
- REST: `GET /api/admin/action-center`, `POST /api/admin/action-center/silences` (`{ itemType, itemId?, audience: "self" | "everyone", until? }`), `DELETE /api/admin/action-center/silences/:id`. Rolle Admin oder Manager (im Controller geprüft), PAT-Scope `action_center:admin`. Wie bei der [Admin-Übersicht](./admin-overview.md) erhalten PATs keine Ausnahme als Konsolen-Admin: Ihre Ansicht enthält nur Einträge aus Workspaces, in denen der Benutzer des Tokens Mitglied ist (instanzweite Einträge bleiben erhalten), und nur Aufgaben aus Bereichen, für die das Token ebenfalls einen Scope hat: Einrichtung / Plattform `clients:admin`, Workspaces `clients:read` (Konfigurationssynchronisation `clients:admin`), Tickets `tickets:read`, Agenten-Automatisierung `agent_chats:read`, Deployments `deployments:read`, Integrationen `connections:admin`, Webhooks `webhooks:admin`, Updates `updates:admin`. Die Zahlen einer eingeschränkten Ansicht beruhen auf den ersten 200 Datensätzen pro Typ.
- Socket: nur interaktive Konsolensitzungen (keine PATs, App-Token oder die statischen Zugangsdaten).

Stummschaltungen für alle werden als Webhook-Ereignisse `action_center.silence.created` und `action_center.silence.removed` veröffentlicht (siehe [Webhooks](./webhooks.md#ereignisse-der-aufgabenzentrale)); persönliche Stummschaltungen bleiben privat.

## Last

Eine Neuberechnung fragt die Quellen nacheinander ab, jeweils mit höchstens drei gleichzeitigen Abfragen, und läuft höchstens alle 2 s; Ereignisse mit hoher Frequenz (Chat-Nachrichten und -Sitzungen, Egress-Entscheidungen, Bearbeitungen von Wissen, Anhänge) lösen keine Neuberechnung aus.

## Weiterführende Themen

- [Admin-Übersicht](./admin-overview.md), [Tickets und Workspaces](./tickets-and-workspaces.md), [Webhooks](./webhooks.md), [Anwendungsupdates](./application-updates.md)
- Gemeinsame Implementierung: `libs/domains/shared/backend/feature-action-center`, `libs/domains/shared/frontend/{data-access,feature}-action-center`
