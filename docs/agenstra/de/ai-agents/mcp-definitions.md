<!-- nav: MCP-Definitionen -->

# MCP-Definitionen

Serverdefinitionen für das Model Context Protocol (MCP), mit denen Sie lokale oder entfernte MCP-Server für Cursor, OpenCode und GitHub Copilot (VS Code) konfigurieren.

## Zweck

Die MCP-Definitionen in `.agenstra/mcp-definitions/` sind die maßgebliche Quelle für die Registrierung der MCP-Server. Der Transformer bildet sie auf das native Format des jeweiligen Tools ab: Cursor verwendet eine einzige Datei `.cursor/mcp.json` mit einem Objekt `mcpServers`, OpenCode ein Objekt `mcp` in `opencode.json` und GitHub Copilot (VS Code) die Datei `.vscode/mcp.json` mit einem Objekt `servers`. Legen Sie die MCP-Server der Pakete **nicht** in `overrides/` ab, es sei denn, Sie benötigen bewusst einen einmaligen Override.

Die Skills für die MCP-Server der Pakete (`ai`, `code`, `knowledge-graph`) liegen im jeweiligen Paket: `tools/<pkg>/src/lib/mcp/SKILL.md`.

## Struktur

- **Ablageort**: `.agenstra/mcp-definitions/`
- **Format**: JSON (`.mcp.json`)
- **Benennung**: Aussagekräftiger Name (z. B. `ai.mcp.json`); der Dateiname ohne Endung oder die `id` im JSON ist die Server-ID

## Schema (ausgewertete Eigenschaften)

Nur die folgenden JSON-Eigenschaften werden ausgewertet; alle anderen werden ignoriert. `id`, `name` und `description` bleiben bewusst erhalten (name und description geben die Transformer nicht aus).

**Gemeinsame Felder**:

| Feld          | Typ     | Beschreibung                                                           |
| ------------- | ------- | ---------------------------------------------------------------------- |
| `id`          | string  | Kennung des Servers (optional; Standard ist der Dateiname ohne Endung) |
| `name`        | string  | Anzeigename (wird nur gelesen, nicht ausgegeben)                       |
| `description` | string  | Kurzbeschreibung (wird nur gelesen, nicht ausgegeben)                  |
| `type`        | string  | `"local"` oder `"remote"`                                              |
| `enabled`     | boolean | Optional; Standard: true                                               |

**Lokale Server** (führen einen Befehl auf dem Rechner aus):

| Feld          | Typ                | Beschreibung                                                                                     |
| ------------- | ------------------ | ------------------------------------------------------------------------------------------------ |
| `command`     | string \| string[] | Auszuführender Befehl. Bei einem Array ist das erste Element der Befehl, der Rest sind Argumente |
| `environment` | object             | Optionale Umgebungsvariablen (Cursor verwendet `env`; als `environment` oder `env` angebbar)     |
| `env`         | object             | Alias für `environment`                                                                          |

**Entfernte Server** (Verbindung zu einer URL):

| Feld      | Typ    | Beschreibung                                  |
| --------- | ------ | --------------------------------------------- |
| `url`     | string | URL des MCP-Servers                           |
| `headers` | object | Optionale HTTP-Header (z. B. `Authorization`) |

Das Feld `args` (für lokale Befehle, wenn `command` ein String ist) wird ebenfalls ausgewertet.

## Beispiel (lokal)

```json
{
  "id": "ai",
  "type": "local",
  "command": ["node", "${workspaceFolder}/tools/ai/mcp-run.cjs"],
  "environment": {},
  "enabled": true
}
```

## Ausgabe je Tool

- **Cursor** Eine einzige Datei `.cursor/mcp.json` mit `mcpServers: { "<id>": { "command", "args", "env", "url", "headers", "enabled" } }` für lokale bzw. `{ "url", "headers", "enabled" }` für entfernte Server. Ein Befehls-Array wird zu `command` (erstes Element) plus `args` (Rest); `environment`/`env` → `env`; `enabled` wird übernommen, sofern es in der Definition gesetzt ist.
- **OpenCode** Objekt `mcp` auf oberster Ebene in `opencode.json`: `mcp: { "<id>": { "type", "command" (array), "environment", "url", "headers", "enabled" } }` gemäß der [OpenCode-Dokumentation zu MCP](https://opencode.ai/docs/mcp-servers/).
- **GitHub Copilot** `.vscode/mcp.json` mit `servers: { "<id>": { "command", "args", "env", "url", "headers" } }` für [MCP in Copilot Chat unter VS Code](https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp-in-your-ide/extend-copilot-chat-with-mcp). Die Zuordnung von command/args/env/url/headers entspricht der für Cursor; Server mit `enabled: false` werden weggelassen (VS Code kennt in dieser Datei kein Feld `enabled`).

## Weiterführende Dokumentation

- [Agenten](./agents.md) Agenten können über `mcp` oder `tools` auf MCP-Server verweisen
- [README](./README.md) Übersicht über `.agenstra/` und die Umwandlung
- [Skills](./skills.md) Skill-Namen der MCP-Pakete (`ai`, `code`, `graph`) und Ablagestruktur
