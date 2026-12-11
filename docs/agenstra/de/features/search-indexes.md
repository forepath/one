<!-- nav: Suchindizes -->

# Suchindizes (Agenstra)

Der Agenstra Controller nutzt **OpenSearch** für die Listen- und Typeahead-Suche über Workspaces, Tickets, Wissen, Regeln, Audit-Statistiken, Deployment-Workflows und -Läufe, Atlassian-Importkonfigurationen und verwandte Entitäten. Die Indizes werden durch Live-Synchronisierung bei Änderungen und durch periodische BullMQ-Reindex-Jobs (`search-reindex.coordinator` / `.unit`) befüllt.

**Workspace-Dateibestände** (`agenstra-workspace-files`) bilden einen separaten Index auf **derselben OpenSearch-Instanz des Controllers**. Sie werden durch Änderungsbenachrichtigungen des Agent-Managers gesteuert (nicht durch die Entitäts-Reindex-Jobs). Siehe [Codesuche im Workspace](./workspace-code-search.md).

Suchabfragen sind stets auf den authentifizierten Client- bzw. Workspace-Zugriff beschränkt (Fail-closed). Ist OpenSearch nicht verfügbar oder liefert es keine Treffer (leere bzw. nicht indizierte Daten, Lücken bei numerischen Werten oder Teilzeichenfolgen), greifen Listen- und Statistik-Endpoints, wo sinnvoll, auf SQL-`ILIKE` oder Filterung im Arbeitsspeicher zurück. Die Codesuche im Workspace greift bei deaktiviertem OpenSearch **nicht** auf ripgrep zurück.

**Instanzweite Kataloge:** `opencode-providers`, `opencode-mcp-servers` und `deployment-connections` (CI/CD-Verbindungen, nur Admin-Liste) werden ohne Workspace-ID indiziert (`instanceScoped: true`). Listen-Endpoints verwenden OpenSearch, sofern aktiviert, und laden anschließend die Postgres-Zeilen in Trefferreihenfolge; andernfalls nutzen sie ILIKE auf den Katalogspalten. Katalog-Aktualisierungsjobs schreiben Suchdokumente per Bulk-Upsert und löschen entfernte IDs bzw. Namen.

**Workspace-Deployments:** `deployment-workflows` und `deployment-runs` sind workspace-bezogen (Workflows: Name, Beschreibung, Repository, Provider-Workflow, Standard-Ref, Verbindung; Läufe: Lauf- und Workflowname, Status, Ref, Commit, Provider-Lauf-ID); `deployment-connections` umfasst Bezeichnung, Provider und Basis-URL. Verbindungsgeheimnisse, Standard-Eingaben von Workflows, Laufeingaben und Logs werden nie indiziert. Live-Hooks beim Erstellen, Aktualisieren und Löschen halten die Dokumente aktuell, die Reindex-Jobs bauen sie neu auf, und Listen-Endpoints greifen auf `ILIKE` zurück. Siehe [Deployments](./deployment.md#suche).

## Bedienung der Konsolenlisten

Listen in der Agent-Konsole (Workspaces/Clients, Umgebungen/Agenten und verwandte Tabellen) verwenden, wo sinnvoll, **Infinite Scroll**: Beim Öffnen wird die erste Seite geladen, beim Scrollen werden weitere Einträge mit `fpcInfiniteScroll` und `fpc-list-append-footer` aus `@forepath/shared/frontend/ui-components` angehängt. Bei Fehlern beim Nachladen pausiert das Laden bis zu einem erneuten Versuch. Die Karten in den Spalten des Ticket-Boards nutzen CDK Virtual Scroll.

### Suchmuster

Suchfelder warten mit einem Debounce (ca. 300 ms) und rufen dann die Listen- bzw. Baum-APIs mit dem Query-Parameter `search` auf. Die globale Ticket- und Wissenssuche fragt die API ab, ohne das komplette Board neu zu laden; die Auswahlfelder für Workspaces/Clients und Agenten laden über `search` eine begrenzte Ergebnismenge neu. Audit und Statistiken behalten den bestehenden serverseitigen `search`-Pfad bei. Ticketfilter pro Spalte und einige Typeaheads für Beziehungen bzw. übergeordnete Elemente filtern ggf. weiterhin bereits geladene Zeilen lokal.

## Konfiguration

Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md) und [Systemanforderungen](../deployment/system-requirements.md).

Bereitgestellte `agenstra-controller`-Stacks starten einen Single-Node-OpenSearch-Container ausschließlich im Compose-Netzwerk (kein Host-Port). Cloud-init setzt `vm.max_map_count=262144`, damit mmapfs starten kann. Bestehende Hosts benötigen ein Stack-Update (oder eine erneute Bereitstellung), um den Dienst zu erhalten.

## Webhook-Ereignisse

- `search.reindex.started`
- `search.reindex.completed`
- `search.reindex.failed`
- `search.document.sync_failed`

Der Abhängigkeitsstatus der Instanz enthält in den Update- bzw. Statusprofilen ein Feld `opensearch`.
