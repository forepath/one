<!-- nav: Suchindizes -->

# Suchindizes (Decabill)

Der Decabill Manager nutzt **OpenSearch** für die Listen- und Typeahead-Suche über alle Abrechnungsentitäten. Die Indizes werden befüllt durch:

1. **Live-Synchronisierung** beim Anlegen, Aktualisieren und Löschen durchsuchbarer Entitäten.
2. **Regelmäßige Neuindizierung über BullMQ** (`search-reindex.coordinator` / `.unit`), damit nach Upgrades von älteren Versionen die Indizes ohne manuelle Schritte befüllt werden.

Suchanfragen wenden die Autorisierungsfilter für Mandant und Benutzer immer serverseitig an. Ist OpenSearch deaktiviert, nicht erreichbar oder liefert es keine Treffer (leere oder nicht indizierte Daten, Lücken bei Zahlen oder Teilzeichenketten), greifen die List-Endpoints auf SQL-`ILIKE` für freigegebene Felder zurück. Abfragen kombinieren `simple_query_string` mit Platzhaltern ohne Beachtung der Groß-/Kleinschreibung (einschließlich der Multi-Fields `.keyword`), sodass auch Teile von Nummern und Codes gefunden werden.

## Listen in der Konsole

Die Listen der Kunden- und Admin-Konsole verwenden, wo sinnvoll, **Infinite Scroll**: Die erste Seite wird sofort geladen, weitere Seiten werden beim Scrollen über `fpcInfiniteScroll` und `fpc-list-append-footer` aus `@forepath/shared/frontend/ui-components` angehängt. Schlägt das Anhängen fehl, pausiert das Scrollen, bis der Benutzer es erneut versucht. Lane-Boards verwenden CDK Virtual Scroll für die Kartenzeilen.

### Suchmuster

Such- und Typeahead-Felder arbeiten mit Debounce (~300 ms) und rufen die List-APIs mit dem Query-Parameter `search` auf. NgRx speichert `search` in den Listenparametern, sodass `loadMore` beim Infinite Scroll ihn wiederverwendet. Die Ergebnisse stammen aus OpenSearch (`searchIds` + Laden der Entitäten) mit `ILIKE` als Fallback. Typeaheads verwenden `limit=20`. Die globale Ticketsuche des Boards fragt die Ticketliste mit `search` (und `projectId`) ab; Filter einzelner Lanes können bereits geladene Zeilen weiterhin lokal filtern.

Die KPI-Übersichtsleisten (Abonnements, Übersicht, Admin-Verträge) verwenden eigene Zusammenfassungs- bzw. Zähl-Endpoints (`GET /subscriptions/summary`, `GET /projects/summary`, `GET /admin/billing/summary`), damit die Summen nicht aus der gerade geladenen Listenseite abgeleitet werden.

Die Listen aktiver und vergangener Aktionen für Kunden verwenden `search` mit SQL-`ILIKE` auf den verknüpften Aktionsfeldern (Einlösungen sind keine eigene OpenSearch-Entität).

Die Angebotslisten für Admins und Kunden indizieren `offers`-Dokumente (`offerNumber`, `status`, `userEmail`, `userId`, `id`) nach demselben Muster aus OpenSearch mit `ILIKE`-Fallback. Siehe [Angebote](./offers.md).

Zu unterzeichnende Dokumente verwenden drei Entitätstypen nach demselben Muster: `documents` (`number`, `title`, `status`, `language`, `customerUserId`, `id`), `document-templates` (`number`, `name`, `id`) und `document-building-blocks` (`number`, `name`, `category`, `id`). Feldwerte, Namen von Parteien und E-Mail-Adressen werden nicht indiziert. Siehe [Dokumente und E-Signaturen](./documents-and-signatures.md#suche).

## Konfiguration

Informationen zu `OPENSEARCH_*` und zur Dimensionierung finden Sie unter [Umgebungskonfiguration](../deployment/environment-configuration.md) und [Systemanforderungen](../deployment/system-requirements.md).

Bereitgestellte `decabill-billing`-Stacks betreiben einen OpenSearch-Container mit einem Knoten ausschließlich im Compose-Netzwerk (ohne Host-Port). Cloud-init setzt `vm.max_map_count=262144`, damit mmapfs starten kann. Bestehende Hosts benötigen ein Stack-Update (oder eine erneute Bereitstellung), um den Dienst zu erhalten.

## Webhook-Events

- `search.reindex.started`
- `search.reindex.completed`
- `search.reindex.failed`
- `search.document.sync_failed`

Der Zustand der Instanzabhängigkeiten enthält in den Update- und Statusprofilen ein Feld `opensearch`.
