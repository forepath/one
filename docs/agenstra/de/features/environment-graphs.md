<!-- nav: Umgebungsgraphen -->

# Umgebungsgraphen

Umgebungsgraphen indizieren, was eine Umgebung (ein Agent) enthält und welchen Kontext ihre Prompts hatten. Sie
beantworten Fragen wie „Welche Module gibt es und wie hängen sie voneinander ab?“, „Wo ist die Dokumentation zu dieser
Datei?“, „Welche Anweisungen und Skills lädt diese Umgebung implizit?“ und „Welche Tickets, Seiten und Dateien hat
dieser Prompt verwendet oder geändert?“.

Agenstra erstellt die Graphen selbst: mit schlanken Scannern für Importe, Symbole, Manifeste und Markdown-Struktur.
Ein Graph-Generator von Drittanbietern ist nicht beteiligt.

Es gibt drei Bereiche:

| Bereich   | Gehalten von     | Inhalt                                                                                                                                                                                                                                |
| --------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Umgebung  | agent-manager    | Ebene `code` (Module, Dateien, Symbole, Importe, Pakete, Dokumente, Konzepte, Anweisungsdateien), Ebene `paths` (Verzeichnisbaum mit Größen, Mount), Ebene `references` (Prompts → Kontext)                                           |
| Workspace | agent-manager    | Wird auf Anfrage aus den Umgebungen des Workspaces zusammengesetzt (nie gespeichert); Knoten-IDs erhalten die Umgebungs-ID als Präfix, Umgebungen, die gegenseitig ihre Mounts genutzt haben, werden verknüpft                        |
| Global    | agent-controller | Ein gespeicherter Metadaten-Snapshot pro Workspace (Umgebungen, wichtigste Module, Sprachen, Wissensseiten und Beziehungen, Tickets, Pläne); der globale Graph ist die Vereinigung der Snapshots, auf die ein Aufrufer zugreifen darf |

Graphdaten gelangen nie in den Container der Umgebung. Der Manager streamt Dateien schreibgeschützt aus dem Worker,
parst sie im Arbeitsspeicher und speichert die Ergebnisse in seiner eigenen Datenbank (`agent_graphs`,
`agent_graph_prompts`). Der Controller speichert Workspace-Snapshots in `workspace_graph_snapshots`.

## Umgebungsgraphen erstellen

- **Start:** Nach dem Start des Agent-Managers (und damit nach jedem Upgrade) baut er den Graphen jeder Umgebung mit
  Worker neu auf. Das geschieht `AGENT_GRAPH_STARTUP_DELAY_MS` nach dem Start (Standard: 30 s); Umgebungen, deren
  Worker noch nicht bereit ist, werden nach 2 Minuten einmal erneut versucht. Mit `AGENT_GRAPH_STARTUP_REBUILD=false`
  überspringen Sie diesen Schritt.

  Die Controller-API baut jeden Workspace-Snapshot `AGENT_GRAPH_SNAPSHOT_STARTUP_DELAY_MS` nach dem Start neu auf
  (Standard: 3 Minuten, damit die Manager zuerst fertig werden). Mit `AGENT_GRAPH_SNAPSHOT_STARTUP_REBUILD=false`
  überspringen Sie diesen Schritt. Worker- und Scheduler-Prozesse lassen ihn aus.

- **Bei Bedarf:** Eine Umgebung ohne Graphen (z. B. eine nach dem Start angelegte) erstellt ihn bei der ersten Abfrage.
- **Änderungssignale:** Änderungen am Dateisystem (das Signal zum Neuaufbau des Workspace-Index) und abgeschlossene
  Runden markieren einen erstellten Graphen als veraltet. Er wird nach 45 s ohne weitere Änderungen neu aufgebaut,
  höchstens alle 2 Minuten pro Umgebung. Umgebungen, die niemand angesehen hat, werden nicht im Hintergrund indiziert.
- **Manuell:** über die Schaltfläche **Neu aufbauen** in der Konsole, `POST /api/clients/:id/agents/:agentId/graph/refresh`
  oder das Tool `agenstra_graph_refresh` des Agenten.
- Pro Manager laufen höchstens zwei Builds gleichzeitig.

Ein Build führt im Worker zwei schreibgeschützte Befehle als Workspace-Benutzer (`agenstra`) aus:

1. Eine `find`-Auflistung des Arbeitsverzeichnisses (`/app`). Abhängigkeits-, Build- und Cache-Verzeichnisse wie
   `node_modules`, `dist`, `.git` und `.venv` werden aufgeführt, aber nicht durchlaufen.
2. `tar`-Streams der Dateien, die sich zu parsen lohnen: Manifeste, Anweisungsdateien, Quellcode und Dokumentation. Sie
   werden gebündelt übertragen; die Archivinhalte werden im Arbeitsspeicher gelesen und nie entpackt. Symbolischen
   Links wird nicht gefolgt.

Dateien, deren Größe und Änderungszeit gleich geblieben sind, verwenden ihr früheres Scan-Ergebnis weiter; bei einem
Neuaufbau werden daher nur geänderte Dateien gestreamt. Gespeichert wird nur die Struktur: Import-Spezifizierer,
Symbolnamen, Überschriften und Links. Dateiinhalte werden nicht gespeichert.

**Nicht geparst:** Zugangsdaten und Geheimnisse (`.env*`, Schlüssel, Zertifikate, `*secret*`, `*credential*`,
`.npmrc`, `.netrc`, `auth.json`, …). Sie erscheinen nur mit ihrem Namen in der Ebene `paths`.

| Grenze                        | Wert             |
| ----------------------------- | ---------------- |
| Aufgeführte Dateien           | 50.000           |
| Geparste Dateien              | 8.000            |
| Bytes pro Datei               | 512 KiB          |
| Bytes pro Build               | 64 MiB           |
| Aufbewahrte Prompt-Datensätze | 500 pro Umgebung |

Wird eine Grenze erreicht, wird der Graph als `truncated` markiert.

### Ebene code

| Knoten            | Quelle                                                                                                                                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module`          | Verzeichnisse mit Manifest: `package.json`, `project.json`, `go.mod`, `Cargo.toml`, `pyproject.toml`, `pom.xml`, Gradle, `.csproj`, `composer.json`, `Gemfile`, `pubspec.yaml`, `mix.exs` |
| `file` / `symbol` | Quelldateien und ihre Deklarationen auf oberster Ebene (TS/JS, Python, Go, Java/Kotlin/Scala, Rust, C#, PHP, Ruby, C/C++, Swift, Dart, Elixir, Lua, Shell)                                |
| `package`         | Externe Abhängigkeiten (Manifeste und nicht aufgelöste Importe)                                                                                                                           |
| `doc` / `concept` | Markdown-Dateien und ihre Überschriften der Ebenen 1–2                                                                                                                                    |
| `instruction`     | `AGENTS.md`, `CLAUDE.md`, Regeln (`.cursor/rules`, `*.mdc`, …), Skills und Befehle (`.opencode`, `.claude`, `.agenstra`)                                                                  |

**Kanten:**

- `contains`
- `imports` (relative Pfade, Pfad-Aliasse aus tsconfig, lokale Paketnamen, Go-Module, Java-/C#-Namespaces, Rust `crate::`)
- `depends_on` (Manifeste)
- `defines`
- `links_to` und `documents` (Markdown-Links und Pfadnennungen)
- `written_in`

Heuristisch ermittelte Kanten sind mit `confidence: inferred` gekennzeichnet. Knoten werden per Label Propagation zu
Communities gruppiert; die Übersicht listet die größten Communities und die am stärksten vernetzten Knoten (Hubs).

### Ebene references

Jeder Prompt (jede Runde) erfasst:

| Art         | Was                                                                                                                                                                                                                                 |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attached`  | Explizit eingebrachter Kontext: Tickets, Wissensseiten, Pläne, Anhänge, ausgewählte Umgebungen, der Workspace-Mount                                                                                                                 |
| `available` | Impliziter Kontext: Anweisungsdateien im Arbeitsverzeichnis sowie die Namen der Anweisungen, Skills, MCP-Server, Befehle, Agenten und Plugins der wirksamen OpenCode-Konfiguration (bei der Konfigurationssynchronisierung erfasst) |
| `used`      | Tool-Aufrufe: gelesene Dateien, durchsuchte Verzeichnisse, verwendete Skills / Sub-Agenten / MCP-Server, mit `agenstra_context_get` gelesene Kontextelemente                                                                        |
| `modified`  | Durch Edit-, Write- oder Patch-Tools geänderte Dateien, mit `agenstra_content_*` geänderte Tickets und Seiten                                                                                                                       |

Erfasst werden nur Verweise: IDs, Namen und Pfade. Tool-Argumente wie Shell-Befehle, Suchmuster und URLs werden
verworfen, ebenso Kontextinhalte. Pfade unterhalb von `/opt/workspace/<mount id>` verknüpfen Umgebungen miteinander.

## Ebenen und Paginierung

| Ebene        | Umgebung | Workspace / global | Inhalt                                                                                                                                                               |
| ------------ | -------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `all`        | ja       | ja (Standard)      | Alle Ebenen zusammengeführt. Knoten-IDs sind gemeinsam, sodass eine Datei mit ihren Importen, ihrem Verzeichnis und den Prompts verknüpft ist, die sie berührt haben |
| `code`       | ja       | ja                 | Code- und Wissensstruktur                                                                                                                                            |
| `paths`      | ja       | ja                 | Verzeichnisbaum                                                                                                                                                      |
| `references` | ja       | ja                 | Prompts und ihr Kontext                                                                                                                                              |
| `knowledge`  | –        | ja                 | Die Metadaten-Snapshots des Controllers: Wissensseiten, Tickets, Pläne, Zusammenfassungen der Umgebungen                                                             |

Graphdokumente werden wie die anderen paginierten Listen mit `offset` / `limit` paginiert. Die Knoten kommen in einer
stabilen Rangfolge: zuerst Workspaces, Umgebungen und Module, dann nach Grad. Jede Seite enthält die Kanten zwischen
ihren Knoten und den Knoten früherer Seiten, sodass alle Seiten zusammen genau den Graphen ergeben. Jede Antwort nennt
die nächste Seite in `nextOffset`; auf der letzten Seite ist der Wert `null`. Workspace- und globale Ansichten werden
einmal pro erster Seite erstellt und eine Minute lang vorgehalten, sodass die folgenden Seiten auf derselben
Zusammensetzung beruhen.

## Konsole

Die Seite **Graphen** (`/graphs/:clientId`, Seitenleiste **Graphen**) bietet drei Bereiche:

- **Umgebung:** Umgebungsauswahl und Build-Status mit **Neu aufbauen**.
- **Workspace:** der zusammengesetzte Graph der Umgebungen des Workspaces. Der Wissens-Snapshot lässt sich
  aktualisieren, wenn er Teil der Ebene ist.
- **Global:** alle Workspaces, auf die Sie zugreifen können.

Jeder Bereich bietet die Ebenenauswahl (Standard: **Alle**) und eine Knotenbegrenzung (Standard: **Alle**). Bei der
Knotenbegrenzung **Alle** werden nacheinander alle Seiten geladen; die Zeichenfläche zeigt den Graphen, sobald alle
Seiten eingetroffen sind (das Layout wird einmal berechnet, nicht pro Seite). Der Canvas-Viewer filtert nach Typ, hebt
Suchtreffer hervor, zeigt die Nachbarschaft der Auswahl und lädt Nachbarn vom Server nach.

Der Viewer bleibt bei jeder Graphgröße reaktionsschnell (getestet mit 1.000.000 Knoten und 2.000.000 Kanten):

- Layout und räumlicher Index laufen in einem Web Worker; Dokumente werden in kleinen Zeitscheiben in den Viewer
  übernommen.
- Ein Frame zeichnet nur, was sichtbar ist. Sind mehr Knoten sichtbar, als sich einzeln zeichnen lassen (etwa 12.000),
  zeigt der Viewer eine **Übersicht**: Benachbarte Knoten werden zu Zellen gruppiert. Jede Zelle zeigt, wie viele
  Knoten sie enthält (Größe), welche Typen das sind (Segmente) und wie stark sie mit anderen Zellen verbunden ist
  (aggregierte Kanten, dunkler = mehr Kanten). Fahren Sie mit der Maus über eine Zelle, um die genaue Anzahl pro Typ
  zu sehen, und klicken Sie darauf, um hineinzuzoomen. Die Gruppierung hängt nur von der Zoomstufe ab.
- Auswahl, Suchtreffer und der Knoten unter dem Mauszeiger werden immer an ihrer tatsächlichen Position gezeichnet,
  auch in der Übersicht.
- Auf langsamen Geräten werden Kanten und Beschriftungen beim Verschieben und Zoomen ausgedünnt; sobald die Ansicht
  ruht, wird der vollständige Frame gezeichnet.

Das Seitenpanel zeigt:

- eine Live-Suche auf dem Server über alle Knoten der Umgebung
- die Attribute des ausgewählten Knotens und seine eingehenden / ausgehenden Beziehungen als Tabellen in voller Breite
  mit eigener Suche
- den absoluten Pfad
- sofern die Ebene Prompt-Verweise enthält, die Prompts mit ihren angehängten, verfügbaren, verwendeten und geänderten
  Verweisen

## Agent-Tools (`agenstra_graph_*`)

Bereitgestellt vom Plattform-MCP-Server `agenstra` (`/api/agent-context/graphs`, Kontext-Token pro Agent, kein
Kontextticket erforderlich):

| Tool                 | Zweck                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `graph_environments` | Umgebungen, deren Graphen der Agent lesen darf, mit Status und Mount-Pfaden                                |
| `graph_overview`     | Module, Hubs, Communities, Anweisungsdateien, neueste Prompts                                              |
| `graph_search`       | Knoten nach Name oder Pfad finden; `environment: "*"` durchsucht alle erreichbaren                         |
| `graph_node`         | Ein Knoten mit eingehenden und ausgehenden Beziehungen                                                     |
| `graph_neighbors`    | Nachbarschaft mit 1–3 Schritten, optional nach Kantentyp                                                   |
| `graph_path`         | Kürzeste Verbindung zwischen zwei Knoten                                                                   |
| `graph_file`         | Symbole, Importe, importierende Dateien, Dokumente und Prompts einer Datei (absoluter oder relativer Pfad) |
| `graph_references`   | Verlauf der Prompt-Verweise / Verweise eines einzelnen Prompts                                             |
| `graph_refresh`      | Den eigenen Graphen neu aufbauen                                                                           |

Die Tools sind schreibgeschützt und in Plan-Sitzungen erlaubt.

## Sicherheit

**Benutzer**

- Routen für Umgebungen und Workspaces erfordern Workspace-Zugriff (`ensureClientAccess`). Umgebungsrouten unterliegen
  zusätzlich der Mitgliedschaftsprüfung: Umgebungen außerhalb des Workspaces antworten mit 404.
- Der Workspace-Graph wird aus den Mitgliedern zusammengesetzt, die der Controller selbst ermittelt, nie aus Angaben im
  Request.
- Der globale Graph ist die Vereinigung der Snapshots der Workspaces, auf die der Aufrufer zugreifen kann. API-Schlüssel
  und Admins ohne PAT sehen alle Workspaces.

**PATs** benötigen `graph:read` (`graph:write` für Aktualisierungen) sowie die Scopes der Daten, die sie andernfalls
offenlegen würden:

- `agent_files:read` für die Ebenen `code` und `paths`
- `agent_chats:read` für Prompt-Verweise
- In Snapshots und im globalen Graphen werden Ticket-, Wissens-, Plan- und Modulknoten ohne `tickets:read`,
  `knowledge:read`, `agent_chats:read` bzw. `agent_files:read` ausgelassen.

**Agenten**

- Agenten lesen die Ebenen `code` und `paths` ihrer eigenen Umgebung und jeder Umgebung, die unterhalb von
  `/opt/workspace` auf demselben Host schreibgeschützt eingebunden ist. Das entspricht genau dem, was der
  schreibgeschützte Bind-Mount `/opt/agents` bereits offenlegt. Eine Umgebung ohne diesen Mount sieht nur ihren
  eigenen Graphen.
- Andere Umgebungen desselben Hosts, die keine Workspace-Partner sind, bleiben anonym: Sie werden nur über die Mount-ID
  identifiziert, und ihre Namen werden weder angezeigt noch lassen sie sich auflösen.
- Graphen der Prompt-Verweise sind auf die eigene Umgebung und vom Controller bestätigte Workspace-Partner beschränkt.
  Bei Partnern werden Prompt-Auszüge entfernt und Titel von Tickets, Seiten und Plänen durch ihre Refs ersetzt, die der
  Agent über `agenstra_context_*` im Rahmen seiner eigenen Berechtigungen auflösen kann.
- Graph-Builds laufen als nicht privilegierter Workspace-Benutzer, schreiben nichts in den Container und folgen nie
  symbolischen Links.
