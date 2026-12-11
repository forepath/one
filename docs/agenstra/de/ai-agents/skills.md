<!-- nav: Skills -->

# Skills

Domänenspezifisches Wissen (Muster, Best Practices) als **MDC** (`.skill.mdc`) in `.agenstra/skills/`.

## Zweck

Skills dokumentieren wiederverwendbares Fachwissen (z. B. TypeScript-Muster, Teststrategien), das Agenten bei Bedarf laden. Tools, die eigene Skill-Dateien unterstützen, erhalten eine Datei pro Skill; bei allen anderen Tools werden die Skills während der Umwandlung in Rules bzw. Anweisungen eingefügt.

## Struktur

- **Ablageort**: `.agenstra/skills/`
- **Format**: MDC (`.skill.mdc`) mit YAML-Frontmatter plus Body
- **Benennung**: Aussagekräftiger Name (z. B. `design-patterns.skill.mdc`, `testing-patterns.skill.mdc`)

Der **Dateiname ohne Endung** (ohne `.skill.mdc`) ist der Schlüssel des Skills. Der **Body** ist der Inhalt des Skills, den die Transformer ausgeben.

## Frontmatter (Metadaten)

Optionale Metadaten zwischen `---` werden eingelesen und stehen im Kontext zur Verfügung; die Transformer verwenden sie nicht (sie leiten Beschreibungen bei Bedarf aus dem Inhalt ab).

| Feld          | Typ    | Beschreibung                                                    |
| ------------- | ------ | --------------------------------------------------------------- |
| `id`          | string | Optionale Kennung (der Schlüssel ist der Dateiname ohne Endung) |
| `name`        | string | Optionaler Anzeigename                                          |
| `description` | string | Optionale Kurzbeschreibung                                      |

## Hinweise zum Inhalt

- **In sich geschlossen** Jede Datei sollte ohne andere Skills verständlich sein.
- **Strukturiert** Verwenden Sie Überschriften, Listen und Codeblöcke, damit Agenten den Inhalt erfassen und anwenden können.
- **Verweisend** Sie dürfen auf Rules oder andere Dokumentation verweisen; vermeiden Sie es, lange Passagen zu duplizieren.

## Beispiel

```mdc
---
id: design-patterns
name: Design Patterns
description: Reusable patterns and trade-offs
---

# Design Patterns

## Factory Pattern

**When to use:** Creating objects of similar types with varying logic.

### Trade-offs

- Reduces coupling; adds an abstraction layer.
```

## Ausgabe je Tool

- **Cursor** Ein Ordner pro Skill unter `.cursor/skills/<name>/` mit einer Datei `SKILL.md` (Frontmatter: `name`, `description`), **mit Ausnahme** der Skills der MCP-Pakete (`ai`, `code`, `graph`). Diese liegen in `tools/<pkg>/src/lib/mcp/SKILL.md` und werden vom zugehörigen MCP-Server als MCP-**Prompt** (und als **Ressource** `skill://<name>`) bereitgestellt; Cursor veröffentlicht zusätzlich schlanke Platzhalter unter `.cursor/skills/`.
- **OpenCode** Gleiche Ordnerstruktur unter `.opencode/skills/<name>/SKILL.md`, einschließlich der schlanken MCP-Platzhalter.
- **GitHub Copilot** Gleiche Ordnerstruktur unter [`.github/skills/<name>/SKILL.md`](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills), einschließlich der schlanken MCP-Platzhalter. Die Skill-Namen der MCP-Pakete in `.agenstra/skills/` werden nicht mit vollständigem Inhalt kopiert.

## Skills der MCP-Pakete

| Skill-Name | Paketpfad                          | MCP-Server-ID     | Prompt / Ressource              |
| ---------- | ---------------------------------- | ----------------- | ------------------------------- |
| `ai`       | `tools/ai/src/lib/mcp/SKILL.md`    | `ai`              | Prompt `ai`, `skill://ai`       |
| `code`     | `tools/code/src/lib/mcp/SKILL.md`  | `code`            | Prompt `code`, `skill://code`   |
| `graph`    | `tools/graph/src/lib/mcp/SKILL.md` | `knowledge-graph` | Prompt `graph`, `skill://graph` |

## Weiterführende Dokumentation

- [Knowledge Graph](./knowledge-graph.md) `graph/graph.json` und der **Knowledge Graph Skill** für die strukturelle Navigation
- [Agenten](./agents.md) Agenten verweisen auf Skills
- [Regeln](./rules.md) Rules und Skills im Vergleich: Rules sind Projektanweisungen, Skills wiederverwendbares Wissen
- [README](./README.md) Übersicht über `.agenstra/` und die Umwandlung
