<!-- nav: AgentCTX -->

# AgentCTX

**AgentCTX (Agent Context)** ist das Kommandozeilen-Binary, das aus einem `.agenstra/`-Kontext werkzeugspezifische Agent-Konfigurationen erzeugt. Es wird aus dem Paket `@forepath/ai` in `tools/ai` gebaut und nutzt dieselbe Umwandlungslogik wie der [Nx-Executor](./README.md#tool-konfigurationen-erzeugen) und die programmatische API, die `tools/ai/README.md` im Repository beschreibt. Es eignet sich, wenn Sie die Umwandlung ohne Nx oder aus einer eigenständigen Installation heraus ausführen möchten.

## Zweck

- **Validieren** Prüft, ob ein Verzeichnis einen gültigen `.agenstra/`-Kontext enthält (z. B. `metadata.json` und die erwartete Struktur).
- **Umwandeln** Liest `.agenstra/` und schreibt Konfigurationen für ein oder mehrere Tools (Cursor, OpenCode, GitHub Copilot) in ein Ausgabeverzeichnis.

agentctx legt `.agenstra/` **nicht** an und erzeugt kein Grundgerüst; orientieren Sie sich am Beispiel `.agenstra/` in diesem Repository.

## Installation

### Aus dem Quellcode (Monorepo)

Bauen Sie das Binary aus dem Paket `tools/ai`:

```bash
nx run ai:scripts-binary
```

Das Binary wird nach `dist/tools/ai/bin/agentctx` geschrieben. So führen Sie es im Wurzelverzeichnis des Repositorys aus:

```bash
./dist/tools/ai/bin/agentctx --help
```

Alternativ nehmen Sie `dist/tools/ai/bin` in Ihren `PATH` auf oder legen einen symbolischen Link an:

```bash
ln -sf "$(pwd)/dist/tools/ai/bin/agentctx" /usr/local/bin/agentctx
```

### Installationsskript (Linux und macOS)

Das Skript `tools/ai/install.sh` installiert das Binary **agentctx** nach `/usr/bin/agentctx`. Es unterstützt gängige Linux-Distributionen und macOS.

**Voraussetzungen**: Node.js (zum Ausführen des Binarys) sowie `curl` oder `wget` (zum Herunterladen des Binarys, wenn Sie nicht aus einer lokalen Datei installieren).

**Einzeiler** (herunterladen und ausführen; erfordert sudo):

```bash
curl -fsSL https://downloads.agenstra.com/agentctx/install.sh | bash
```

So verwenden Sie eine eigene Download-URL für das Binary:

```bash
AGENTCTX_INSTALL_URL=https://example.com/agentctx curl -fsSL https://downloads.agenstra.com/agentctx/install.sh | bash
```

Fehlen Node.js oder curl, versucht das Installationsskript, sie über den Paketmanager des Systems zu installieren. Auf nicht unterstützten Systemen installieren Sie [Node.js](https://nodejs.org/) und curl bzw. wget manuell und führen das Skript anschließend erneut aus.

## Verwendung

```text
agentctx [options]
```

### Optionen

| Option              | Kurzform | Beschreibung                                                                       |
| ------------------- | -------- | ---------------------------------------------------------------------------------- |
| `--path <dir>`      | `-p`     | Verzeichnis, das `.agenstra/` enthält (Standard: `.`)                              |
| `--target <list>`   | `-t`     | Kommagetrennte Ziele: `cursor`, `opencode`, `github-copilot` (Standard: alle drei) |
| `--outputDir <dir>` | `-o`     | Basis-Ausgabeverzeichnis für die erzeugten Konfigurationen (Standard: `.`)         |
| `--dry-run`         | -        | Prüft nur, ob `.agenstra/` vorhanden ist; schreibt keine Dateien                   |
| `--help`            | `-h`     | Zeigt die Hilfe an und beendet das Programm                                        |

### Voraussetzungen

- Der Pfad (Standard: aktuelles Verzeichnis) muss ein Verzeichnis `.agenstra/` mit einer gültigen `metadata.json` enthalten. Andernfalls bricht agentctx mit einem Fehler ab und wandelt nichts um.

### Beispiele

Ohne Argumente sucht agentctx `.agenstra/` im aktuellen Verzeichnis und schreibt `.cursor/`, `.opencode/`, `.github/` (und die OpenCode-Dateien im Wurzelverzeichnis) in denselben Ordner:

```bash
agentctx
```

Mit einem bestimmten Projektverzeichnis; die Ausgabe landet ebenfalls dort (der Standardwert `--outputDir .` wird relativ zu `--path` aufgelöst):

```bash
agentctx --path /path/to/my-app
```

In ein anderes Verzeichnis schreiben (z. B. einen Staging-Ordner):

```bash
agentctx --outputDir generated
agentctx --path /path/to/my-app --outputDir dist/agent-config
```

Nur die Konfiguration für Cursor und OpenCode erzeugen:

```bash
agentctx --target cursor,opencode
```

Prüfen, ob `.agenstra/` vorhanden ist, ohne Dateien zu schreiben:

```bash
agentctx --dry-run
```

Hilfe anzeigen:

```bash
agentctx --help
```

### Ausgabe

Ohne `--dry-run` schreibt agentctx die werkzeugspezifische Ausgabe unter `<outputDir>/` in die jeweils üblichen Verzeichnisse der Tools:

- `<outputDir>/.cursor/`: Cursor-Rules, Befehle, Skills, Agenten, `mcp.json`
- `<outputDir>/.opencode/`: OpenCode-Befehle und -Agenten; dazu `AGENTS.md` und `opencode.json` direkt im Ausgabeverzeichnis
- `<outputDir>/.github/`: Anweisungen für GitHub Copilot, benutzerdefinierte Agenten (`.github/agents/`) und Skills (`.github/skills/`)
- `<outputDir>/.vscode/mcp.json`: MCP-Server für Copilot Chat (bei der Umwandlung für github-copilot)

Mit dem Standardwert `--outputDir .` schreibt `agentctx` im Wurzelverzeichnis Ihres Projekts `.cursor/`, `.opencode/`, `.github/` usw. direkt in diesen Ordner. Verwenden Sie ein anderes Ausgabeverzeichnis (z. B. `--outputDir generated`), kopieren oder verlinken Sie die erzeugten Inhalte bei Bedarf in das Wurzelverzeichnis Ihres Projekts. Nach der Umwandlung werden die Dateien aus `.agenstra/overrides/` darübergelegt; Overrides können erzeugte Inhalte also überschreiben oder ergänzen.

Bei Erfolg gibt agentctx pro Ziel eine Zeile aus und endet mit dem Exit-Code 0. Bei Validierungs- oder Umwandlungsfehlern schreibt es die Fehler nach stderr und endet mit dem Exit-Code 1.

## Weiterführende Dokumentation

- [README](./README.md) Übersicht über `.agenstra/` und das Erzeugen von Tool-Konfigurationen
- [Regeln](./rules.md) Projektanweisungen in `.agenstra/rules/`
- [Befehle](./commands.md) Slash-Befehle in `.agenstra/commands/`
- [Agenten](./agents.md) Agenten und Subagenten in `.agenstra/agents/` und `subagents/`
