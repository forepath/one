<!-- nav: Admin-Übersicht -->

# Admin-Übersicht

Ein Dashboard mit den wichtigsten Kennzahlen der Instanz für Administratoren und Manager, zusammengefasst über alle Workspaces oder für einen einzelnen Workspace.

## Übersicht

Administratoren und Manager öffnen den Admin-Modus (**Modus → Admin**); dessen Startseite ist die **Übersicht** (`/overview`, ein einzelner Workspace unter `/overview/:clientId`) in der Agentenkonsole. Die Seite ist wie die [Audit-Seite](./usage-statistics.md) aufgebaut:

- **Übersichtsleiste**: Workspaces, aktive Agenten, Nachrichten, Token, Kosten (USD) und offene Tickets. Die Karte der offenen Tickets wechselt in einen Warnzustand, wenn im Zeitraum autonome Ticket-Läufe fehlgeschlagen sind.
- **Workspace-Chip** in der Kopfzeile der Seite (wie auf den Boards für Tickets, Seiten und Aufgaben): zeigt den betrachteten Workspace oder **Alle Workspaces** (die Startansicht) und öffnet den Workspace-Wechsel, dessen erste Zeile **Alle Workspaces** ist.
- **Filterleiste**: Zeitraum (`Von`, `Bis`, standardmäßig die letzten 30 Tage) und Gruppierung (`Tag` oder `Stunde`). Die angewendeten Filter werden in der URL gespeichert (`?f=`) und bleiben bei einem Workspace-Wechsel erhalten; so können Sie eine Ansicht teilen oder neu laden.
- **Panels**:
  - **Nachrichten im Zeitverlauf**: Chat-Nachrichten pro Tag oder Stunde, wie auf der Audit-Seite.
  - **Aktivität im Zeitraum**: aktive Agenten, aktive Benutzer (mit Chat-Aktivität im Zeitraum), Nachrichten, Token und Kosten.
  - **Tickets und Automatisierung**: offene Tickets (zu erledigen, in Bearbeitung, Prototyp), Tickets in Bearbeitung, im Zeitraum gestartete autonome Ticket-Läufe (inklusive fehlgeschlagener, abgelaufener oder eskalierter Läufe) sowie aktuell ausstehende oder laufende Läufe.
  - **Pipelines und Aufgaben**: im Zeitraum erstellte Pipeline-Läufe (inklusive fehlgeschlagener oder abgelaufener Läufe), im Zeitraum gestartete Läufe geplanter Agentenaufgaben (inklusive fehlgeschlagener Läufe) und Wissensseiten.
  - **Sicherheit im Zeitraum** und **Sicherheitsereignisse im Zeitverlauf**: verworfene und markierte Nachrichten, blockierte Ziele und beobachtete (würde blockieren) Ziele.
  - **Workspaces** (nur bei allen Workspaces): die Kennzahlen pro Workspace nebeneinander, sortiert nach den meisten Nachrichten. Wenn Sie eine Zeile wählen, beschränkt sich die Seite auf diesen Workspace.

Jedes Bereichs-Panel verlinkt auf seine Seite (Audit, Tickets, Pipelines), beschränkt auf den gewählten Workspace, sofern einer gewählt ist.

Die Chat- und Sicherheitssummen entsprechen den Zahlen der Audit-Seite für denselben Workspace und Zeitraum. Ticket- und Wissenszahlen geben den aktuellen Stand wieder; Lauf- und Chat-Zahlen beziehen sich auf den Zeitraum.

## Workspaces und Gesamtzahlen

Agenstra kennt keine Mandanten; der Workspace bildet den Geltungsbereich. Mit **Alle Workspaces** zeigen Übersichtsleiste und Panels die Gesamtzahlen aller Workspaces (Summen; aktive Benutzer zählen nur einmal, auch wenn sie in mehreren Workspaces arbeiten) und den Vergleich pro Workspace. Ist im Chip ein Workspace gewählt (oder eine Zeile des Vergleichs), zeigen sie nur diesen Workspace.

## Zugriff

- Routen-Guard: `adminGuard` (Admins und Manager); erster Eintrag der Admin-Seitenleiste und die Seite, auf der Admins und Manager nach der Anmeldung landen.
- API: `GET /api/admin/overview?clientId=&from=&to=&groupBy=` (Rolle Admin oder Manager, im Controller geprüft; Modus mit API-Schlüssel erlaubt). PATs benötigen den Scope `statistics:admin`, den nur Admins und Manager vergeben können, und sehen nur die Workspaces, in denen sie Mitglied sind (keine Ausnahme als Konsolen-Admin für PATs).
  - `clientId` muss ein zugänglicher Workspace sein (andernfalls `403`).
  - `from` / `to` haben das Format `YYYY-MM-DD` (standardmäßig die letzten 30 Tage); `groupBy` ist `day` (höchstens 366 Tage) oder `hour` (höchstens 31 Tage). Andere Werte liefern `400`.

Die Antwort enthält die zusammengefassten `metrics`, die `series` / `securitySeries` der Audit-Zusammenfassung und einen Eintrag pro Workspace in `workspaces`. Siehe die [OpenAPI-Spezifikation](../../../../libs/domains/agenstra/backend/feature-agent-controller/spec/openapi.yaml) (`AdminOverviewResponse`).

## Weiterführende Themen

- [Nutzungsstatistiken](./usage-statistics.md) zur Audit-Seite und zu den Statistiken hinter den Chat- und Sicherheitszahlen
- [Tickets und Workspaces](./tickets-and-workspaces.md), [Ticket-Automatisierung](./ticket-automation.md), [Deployments](./deployment.md), [Agentenaufgaben](./agent-tasks.md)
- [Authentifizierung](./authentication.md) zu den Rollen Admin und Manager sowie den PAT-Scopes
