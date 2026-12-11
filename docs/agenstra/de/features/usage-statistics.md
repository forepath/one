<!-- nav: Nutzungsstatistiken -->

# Nutzungsstatistiken

Nutzungsstatistiken im **Agent-Controller** fassen Kennzahlen auf Produktebene zusammen: wie Chat und Filter genutzt werden, wie sich Entitäten im Zeitverlauf ändern, und übergeordnete Zusammenfassungen. Sie ergänzen die **Container-Statistiken** (CPU, Arbeitsspeicher, Netzwerk), die der Agent-Manager über den Chat-WebSocket liefert und die unter [Agentenverwaltung](./agent-management.md) beschrieben sind.

## Übersicht

Statistiken helfen Betreibern und Admins bei Fragen wie: Wie viel Assistenten-Verkehr hat ein Workspace erzeugt, wie oft haben Filter Nachrichten verworfen oder markiert, und welche Änderungen an Entitäten gab es in einem Zeitraum? Der Controller stellt die Daten über HTTP bereit und bindet sie in eine identitätsbewusste Aggregation ein (siehe Anwendungsmodul des Controllers).

## Statistiken pro Workspace

Basispfad-Muster: `/api/clients/{id}/statistics/...` (erfordert Zugriff auf diesen Client).

| Bereich                    | Zweck                                                                                                                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Zusammenfassung**        | Aggregierte Zahlen wie Nachrichten, Wörter, Zeichen und filterbedingte Verwerfungen für den Workspace                                                                                                     |
| **Chat-Ein-/Ausgabe**      | Zeitlich begrenzte oder in Intervalle gruppierte Kennzahlen zu Chat-Eingabe und -Ausgabe für Nutzungsberichte                                                                                             |
| **Verworfene Nachrichten** | Kennzahlen, wenn Filterregeln Nachrichten verwerfen                                                                                                                                                       |
| **Markierte Nachrichten**  | Kennzahlen, wenn Nachrichten markiert statt verworfen werden                                                                                                                                              |
| **Egress-Ereignisse**      | Entscheidungen des Egress-Guards zum Web-Verkehr (`allowed`, `blocked`, `observed`, `error`) pro Agent, von den Managern übernommen; filterbar nach `agentId`, `kind`, `decision`, `from`, `to`, `search` |
| **Entitätsereignisse**     | Audit-artige Änderungsereignisse an Entitäten, die für Statistik-Dashboards relevant sind                                                                                                                 |

Globale Entsprechungen gibt es unter `/api/statistics/...` für workspace-übergreifende Ansichten, sofern Ihre Rolle aggregierten Zugriff erlaubt (Query-Parameter wie die optionale Eingrenzung per `clientId` finden Sie in OpenAPI).

Egress-Ereignisse liegen in `statistics_egress_events` und werden über `GET /api/clients/{id}/statistics/egress-events` bereitgestellt (global: `GET /api/statistics/egress-events`). Die Konsolenseite **Audit** (`/audit`) zeigt den Web-Verkehr als Diagramm neben verworfenen und markierten Nachrichten. Siehe [Egress-Filterung](./egress-filtering.md) und [Nachrichtenfilter](./message-filters.md).

## Wer worauf zugreifen darf

- **Client-bezogene Routen** Es gelten dieselben Client-Zugriffsregeln wie bei anderen Controller-APIs (zuzüglich Admin-Sichtbarkeit, wo dokumentiert).
- **Globale Routen** Gedacht für Administratoren oder Rollen, die Aggregate über alle zugänglichen Clients sehen dürfen; das genaue Verhalten ist in den OpenAPI-Beschreibungen der einzelnen Operationen festgelegt.
- **Admin-Übersicht** Admins und Manager erhalten ein Instanz-Dashboard auf Basis dieser Statistiken (zuzüglich Tickets, Läufen und Wissen): siehe [Admin-Übersicht](./admin-overview.md).

## Abgrenzung zu Container-Statistiken

| Aspekt                    | Quelle                                                                              | Typische Verwendung                                                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Nutzungsstatistiken**   | HTTP-API des Agent-Controllers                                                      | Dashboards, betriebliche Nutzung, Compliance-Berichte                                                                                  |
| **Container-Statistiken** | WebSocket des Agent-Managers (`containerStats`, über den Controller weitergeleitet) | Live-Zustand eines laufenden Agent-Containers (standardmäßig Abfrage alle 15 s im Manager; siehe `CONTAINER_STATS_SCHEDULER_INTERVAL`) |

## Weiterführende Dokumentation

- **[Admin-Übersicht](./admin-overview.md)** Dashboard für Admins und Manager über alle Workspaces oder einen einzelnen
- **[Egress-Filterung](./egress-filtering.md)** Audit-Ereignisse zum Web-Verkehr
- **[Nachrichtenfilter](./message-filters.md)** Verworfene und markierte Nachrichten
- **[Backend Agent Controller](../applications/backend-agent-controller.md)** Übersicht der Endpoint-Gruppen
- **[Agentenverwaltung](./agent-management.md)** Container-Statistiken und Lebenszyklus von Agenten
- **[Authentifizierung](./authentication.md)** Rollen und Zugriffsmodi

## API-Referenz

- [Agent Controller OpenAPI](/spec/agent-controller/openapi.yaml) `/clients/{id}/statistics/*` (einschließlich `egress-events`) und `/statistics/*`

---

_Antwortschemas und Query-Parameter finden Sie in der OpenAPI-Spezifikation._
