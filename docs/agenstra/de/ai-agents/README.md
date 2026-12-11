<!-- nav: KI-Agenten -->

# KI-Agenten-Kontext (.agenstra)

Anleitungen für KI-Programmierassistenten, die in diesem Monorepo an **Agenstra** arbeiten. Sie beschreiben den Agentenkontext `.agenstra/` des Workspaces, mit dem Sie Cursor, OpenCode und GitHub Copilot aus einer einzigen, werkzeugunabhängigen Quelle konfigurieren.

Informationen zum **Laufzeit**-Chat zwischen Agenstra und Coding-Agenten in Worker-Containern finden Sie unter [Agent-Runtime (OpenCode)](./agent-runtime.md). Wie Ticket- und Wissenskontext zur Laufzeit zu den Agenten gelangt, beschreibt [Agent Context MCP](./context-mcp.md).

## Übersicht

Der Kontext `.agenstra/` ist die **zentrale Quelle** für Rules, Befehle, Skills, Agenten und Tools. Der Transformer `@forepath/ai` liest dieses Verzeichnis und erzeugt daraus werkzeugspezifische Konfigurationen. So pflegen Sie nur einen Satz Dateien und generieren bei Bedarf die Ausgabe für Cursor, OpenCode und GitHub Copilot.

**Wesentliche Merkmale**:

- **Werkzeugunabhängig** Die Quelldateien enthalten keine herstellerspezifische Syntax
- **Kombinierbar** Rules, Befehle, Skills und Agenten sind getrennt und wiederverwendbar
- **Versionierbar** Committen Sie `.agenstra/` in Git und teilen Sie es mit dem Team
- **Umwandlung bei Bedarf** Erzeugen Sie Tool-Konfigurationen mit `nx` oder über die Transformer-API

## Verzeichnisstruktur

```
.agenstra/
├── metadata.json          # Project metadata (required: version, appName; optional: description). Only appName is passed to context.
├── rules/                 # Instruction-based rules (.mdc)
├── commands/              # Reusable prompts (.command.mdc)
├── skills/                # Reusable skill docs (.skill.mdc)
├── agents/                # Primary agent configs (.agent.mdc)
├── subagents/             # Subagent configs (.subagent.mdc)
├── mcp-definitions/       # MCP server definitions (JSON) → Cursor/OpenCode/Copilot MCP config
└── overrides/             # Manual overrides (copied last, can overwrite generated content)
    ├── .cursor/           # Cursor-specific overrides
    ├── .opencode/         # OpenCode-specific overrides
    ├── .github/           # GitHub Copilot instruction overrides
    ├── .vscode/           # GitHub Copilot MCP overrides (.vscode/mcp.json)
    ├── AGENTS.md          # Override OpenCode AGENTS.md
    └── opencode.json      # Override OpenCode config
```

## Komponenten

### [Regeln](./rules.md)

Projektweite Anweisungen (Coding-Standards, Architektur, Tests, Sicherheit). Sie liegen als **MDC** (`.mdc`) in `rules/` und werden in Cursor-Rules (`.mdc`), die OpenCode-Datei `AGENTS.md` (zusammengeführt) und Repository-Anweisungen für GitHub Copilot umgewandelt.

### [Befehle](./commands.md)

Wiederverwendbare Slash-Befehle mit Prompts und optionaler Bindung an einen Agenten. Sie liegen als **MDC** (`.command.mdc`) in `commands/` (YAML-Frontmatter plus Body als Prompt) und werden in Cursor-Befehle (`.md`) und OpenCode-Befehle (`.md` mit Frontmatter) umgewandelt. Für GitHub Copilot erzeugt der Transformer keine Befehle; konfigurieren Sie Copilot bei Bedarf separat.

### [Skills](./skills.md)

Domänenspezifisches Wissen (Muster, Best Practices) als **MDC** (`.skill.mdc`) in `skills/`. Tools mit Skill-Unterstützung erhalten sie als eigene Skill-Ordner (`SKILL.md`); das ältere Zusammenführen in die Anweisungen wird für die aktuellen Ziele nicht verwendet.

### [Knowledge Graph](./knowledge-graph.md)

Vorab berechnete Karte des Monorepos unter `graph/graph.json` (Projekte, OpenAPI/AsyncAPI, Konzepte aus der Dokumentation). Sie wird im Pre-Commit-Hook neu erzeugt und gestagt. Verwenden Sie sie zusammen mit dem **Knowledge Graph Skill**.

### [Agenten](./agents.md)

Primäre Agenten und Subagenten, definiert als **MDC** (YAML-Frontmatter plus Body) in `agents/` (`.agent.mdc`) und `subagents/` (`.subagent.mdc`). Das Frontmatter enthält id, name, description, mode, temperature, model und tools; der Body ist der Prompt bzw. enthält die Anweisungen. Daraus entstehen Cursor-Agenten (`.md`), OpenCode-Agenten (`.md`) und benutzerdefinierte Agenten für GitHub Copilot (`.github/agents/<id>.agent.md`).

### [MCP-Definitionen](./mcp-definitions.md)

MCP-Serverdefinitionen (lokaler Befehl oder entfernte URL) in `mcp-definitions/`. Sie werden in Cursor `.cursor/mcp.json`, OpenCode `opencode.json` (Objekt `mcp`) und GitHub Copilot `.vscode/mcp.json` (Objekt `servers`) umgewandelt. Server des Workspaces: `ai`, `code`, `knowledge-graph`.

### [agentctx](./agentctx.md)

CLI zum Validieren und Umwandeln von `.agenstra/`, ohne Abhängigkeit von Nx.

### Overrides

Manuelle Overrides in `overrides/` werden **nach** der Umwandlung in das Ausgabeverzeichnis kopiert. So können Sie automatisch erzeugte Inhalte überschreiben oder ergänzen. Die Struktur der Overrides entspricht der Ausgabestruktur:

- `.agenstra/overrides/.cursor/...` → kopiert nach `outputDir/.cursor/...` (Cursor)
- `.agenstra/overrides/.opencode/...` → kopiert nach `outputDir/.opencode/...` (OpenCode)
- `.agenstra/overrides/AGENTS.md` → kopiert nach `outputDir/AGENTS.md` (OpenCode)
- `.agenstra/overrides/opencode.json` → kopiert nach `outputDir/opencode.json` (OpenCode)
- `.agenstra/overrides/.github/...` → kopiert nach `outputDir/.github/...` (GitHub Copilot)
- `.agenstra/overrides/.vscode/...` → kopiert nach `outputDir/.vscode/...` (GitHub Copilot MCP)

Mit Overrides können Sie:

- Generierte Dateien anpassen, ohne die Quelle in `.agenstra/` zu ändern
- Werkzeugspezifische Dateien ergänzen, die der Transformer nicht erzeugt
- Einzelne generierte Dateien ersetzen (z. B. eine eigene `AGENTS.md` für OpenCode)

## Tool-Konfigurationen erzeugen

Nachdem Sie `.agenstra/` bearbeitet haben, erzeugen Sie die Ausgabe für ein oder mehrere Tools:

**Mit agentctx** Verwenden Sie das CLI-Binary **agentctx**, das aus `tools/ai` gebaut wird; Installation und Verwendung beschreibt [agentctx](./agentctx.md).

**Mit Nx** (sofern das Projekt ein Target `agenstra-transform` hat):

```bash
nx run my-app:agenstra-transform --target=cursor,opencode,github-copilot --outputDir=generated
```

**Über die API**:

```ts
import { transform } from '@forepath/ai';

transform({
  source: '.agenstra',
  target: ['cursor', 'opencode', 'github-copilot'],
  outputDir: 'generated',
  dryRun: false,
});
```

Die Ausgabe landet unter `outputDir/` in den üblichen Verzeichnissen: `outputDir/.cursor/`, `outputDir/.opencode/`, `outputDir/.github/` (dazu die OpenCode-Dateien `AGENTS.md` und `opencode.json` direkt im Ausgabeverzeichnis). Kopieren oder verlinken Sie diese bei Bedarf in das Wurzelverzeichnis Ihres Projekts (z. B. `generated/.cursor` → `.cursor`).

## Weiterführende Dokumentation

- **[Anwendungen](../applications/README.md)** Backend- und Frontend-Anwendungen
- **[Architektur](../architecture/README.md)** Systemarchitektur
- **[Funktionen](../features/README.md)** Produktfunktionen
- **[Bereitstellung](../deployment/README.md)** Anleitungen zur Bereitstellung
- **[Sicherheit](../security/README.md)** Sicherheitsdokumentation
- **[Fehlerbehebung](../troubleshooting/README.md)** Häufige Probleme und Debugging

---

_Detaillierte Schemas und Beispiele zu den einzelnen Komponenten finden Sie auf den jeweiligen Dokumentationsseiten._
