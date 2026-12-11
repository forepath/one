<!-- nav: Knowledge Graph -->

# Knowledge Graph

Der Knowledge Graph des Monorepos hilft Menschen und KI-Agenten, die Struktur zu verstehen, ohne immer wieder jede Quelldatei durchsuchen zu müssen.

## Wozu es ihn gibt

Große Nx-Workspaces umfassen viele Apps und Bibliotheken. Der Graph führt zusammen:

- Nx-**Projekt**-Abhängigkeiten (`app` / `lib` / `tool`)
- Produktive **npm-Pakete**, über Nx `createPackageJson` den einzelnen Apps zugeordnet (entspricht einer SBOM)
- **patch-package**-Dateien unter `patches/`, sofern sie ein zugeordnetes Paket betreffen
- **OpenAPI**-Operationen und **AsyncAPI**-Kanäle
- **Markdown**-Konzepte unter `docs/<domain>/`
- Heuristische **implements**-Verknüpfungen von Nest-Controllern zu OpenAPI-Pfaden und von Gateways zu AsyncAPI-Kanälen
- Architekturquellen: Controller, Gateways, Jobs, Services, Repositorys, Entitäten, DTOs, Guards, Module, Domänen-Provider, zusammengeführte NgRx-`state`-Slices, E-Mail-Vorlagen und Webhook-Events

Die Artefakte liegen hier:

| Datei              | Zweck                                                             |
| ------------------ | ----------------------------------------------------------------- |
| `graph/graph.json` | Maschinenlesbare Knoten und Kanten                                |
| `graph/graph.html` | Lokale Debugging-Oberfläche (ausliefern mit `nx run graph:serve`) |

## Graph erzeugen

Im Wurzelverzeichnis des Workspaces:

```bash
nx run graph:generate-kg
```

Der Befehl baut bei Bedarf `@forepath/graph` und schreibt `graph/graph.json` und `graph/graph.html`.

Alternativ auch so:

```bash
nx generate @forepath/graph:generate-kg
```

### Im Browser ansehen

```bash
nx run graph:serve
```

Startet einen statischen Server unter [http://127.0.0.1:4211/](http://127.0.0.1:4211/), der das Verzeichnis `graph/` ausliefert. Bei Bedarf übergeben Sie `--port` bzw. `--dir` nach `--`.

### Pre-Commit

Der Husky-Hook `pre-commit` erzeugt den Graphen bei jedem Commit neu und stagt die Artefakte:

```bash
nx run graph:generate-kg
git add graph/graph.json graph/graph.html
```

Die committeten Graph-Dateien bleiben so ohne zusätzlichen manuellen Schritt aktuell.

## Schema im Überblick

- **Knoten:** `app`, `lib`, `tool`, `package`, `patch`, `domain`, `context`, `feature-group`, `controller`, `gateway`, `job`, `service`, `repository`, `entity`, `dto`, `guard`, `module`, `state`, `provider`, `email`, `webhook-event`, `doc`, `readme`, `openapi`, `asyncapi`, `diagram`, `endpoint`, `concept`
- **Kanten:** `depends_on`, `contains`, `implements`, `documents`, `belongs_to`

ID-Muster und Rezepte zur Traversierung beschreibt der **Knowledge Graph Skill** (`tools/graph/src/lib/mcp/SKILL.md`, auch als MCP-Prompt `graph` verfügbar).

## Den Graphen mit KI-Tools nutzen

1. Laden Sie den **Knowledge Graph Skill** über den MCP-Prompt `graph` des knowledge-graph-Servers (Quelle: `tools/graph/src/lib/mcp/SKILL.md`).
2. Verwenden Sie bevorzugt den **knowledge-graph-MCP** (`.agenstra/mcp-definitions/knowledge-graph.mcp.json` → Cursor `.cursor/mcp.json`). Tools: `graph_r1`, `graph_docs`, `graph_endpoint`, `graph_search`, `graph_impact`, `graph_mentions`.
3. Alternativ nutzen Sie die CLI: `nx run graph:query -- r1 <project>`, `nx run graph:impact -- --base main`, `nx run graph:query -- mentions <project>`.
4. Fügen Sie **nicht** die gesamte `graph/graph.json` in den Kontext ein; die Rezept-Tools liefern kompakte Nachbarschaften.
5. Öffnen Sie optional `graph/graph.html` über `nx run graph:serve`, um den Graphen visuell zu untersuchen.
6. Fehlen Kanten, greifen Sie auf den Quellcode unter dem `root` des jeweiligen Projekts zurück.
7. Verwenden Sie `graph_mentions`, wenn Sie textuelle Verwender benötigen, die nicht als Nx-Kanten `depends_on` deklariert sind.

Bauen Sie die MCP- und CLI-Einstiegspunkte nach Änderungen an den Graph-Tools neu (oder lassen Sie den Launcher sie beim ersten Start bauen):

```bash
nx run graph:build

# or: node tools/graph/mcp-run.cjs  # builds dist if missing, then starts MCP
```

## Sicherheit

Der Generator indiziert **nur Pfade und API-Metadaten**. Er überspringt sensible Pfadnamen (z. B. `.env*`, `*secret*`, `*credential*`) und übernimmt weder Werte von Umgebungsvariablen noch Token oder verschlüsselte Secrets in `graph.json`.

Die Verzeichnisse `__fixtures__`, `.angular` und `.cache` werden bei der Erkennung übersprungen, damit Test-Sandboxes und Build-Caches die Ergebnisse zur Auswirkungsanalyse nicht verfälschen. `graph_mentions` lässt außerdem einzelne Token mit weniger als 8 Zeichen weg und ignoriert Treffer in Cache- und Fixture-Pfaden.

## Implementierung

Plugin-Paket: `tools/graph` (`@forepath/graph`), unterlizenziert unter AGPL-3.0.
