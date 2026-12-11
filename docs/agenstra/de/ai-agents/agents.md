<!-- nav: Agenten -->

# Agenten und Subagenten

Primäre Agenten und Subagenten werden als **MDC-Dateien** (YAML-Frontmatter plus Body) in `.agenstra/agents/` und `.agenstra/subagents/` definiert.

## Zweck

Agenten sind spezialisierte KI-Rollen (z. B. Architekt, Code-Reviewer). Subagenten sind fokussierte Helfer, die ein primärer Agent aufrufen kann (z. B. für allgemeine Recherche oder Erkundung). Jeder Agent liegt in einer eigenen Datei `.agent.mdc` bzw. `.subagent.mdc`, sodass Sie ihn versionieren und wiederverwenden können. Der Transformer gibt sie im jeweils erwarteten Format aus (Cursor `.md` in `.cursor/agents/`, OpenCode `.md` in `.opencode/agents/`, GitHub Copilot `.agent.md` in `.github/agents/`).

## Struktur

- **Primäre Agenten**: `.agenstra/agents/`: Dateien mit dem Namen `<name>.agent.mdc`
- **Subagenten**: `.agenstra/subagents/`: Dateien mit dem Namen `<name>.subagent.mdc`

Jede Datei ist eine **MDC**-Datei (Markdown mit Frontmatter): zuerst ein YAML-Block zwischen `---`-Trennzeilen mit den Metadaten, danach ein Markdown-Body mit dem Prompt bzw. den Anweisungen. Der **Dateiname ohne Endung** (z. B. `architect` aus `architect.agent.mdc`) ist die Agent-ID, die in Ausgabedateinamen und Verweisen verwendet wird. Das Frontmatter kann zusätzlich ein Feld `id` für die Anzeige oder aus Kompatibilitätsgründen enthalten.

## Frontmatter (ausgewertete Eigenschaften)

Nur die folgenden Frontmatter-Felder werden ausgewertet; alle anderen werden ignoriert.

**Alle Tools (Cursor, OpenCode, GitHub Copilot)**:

| Feld          | Typ    | Beschreibung                                                     |
| ------------- | ------ | ---------------------------------------------------------------- |
| `id`          | string | Optionale Kennung (der Ausgabeschlüssel ist der Dateiname ohne Endung) |
| `name`        | string | Anzeigename                                                      |
| `description` | string | Kurzbeschreibung für das Modell und die Oberfläche               |

**Nur OpenCode** (ausgegeben als [OpenCode-Agenten-Markdown](https://opencode.ai/docs/agents/#markdown)):

| Feld          | Typ              | Beschreibung                                                                 |
| ------------- | ---------------- | ---------------------------------------------------------------------------- |
| `mode`        | string           | `"primary"` oder `"subagent"`                                                |
| `temperature` | number           | Optionale Modelltemperatur                                                   |
| `model`       | string           | Optionales abweichendes Modell                                               |
| `tools`       | object           | Tool-Zugriff: `write`, `edit`, `bash` (jeweils `true` oder `false`). Legt fest, was der Agent tun darf. |

**Body**: Der Inhalt unterhalb des Frontmatters ist der **Prompt** bzw. sind die **Anweisungen** des Agenten. Alle Tools geben ihn als Hauptinhalt aus. Ist der Body leer, verwendet der Transformer `description` als Body.

## Beispiel (primärer Agent)

```mdc
---
id: code-architect
name: Code Architect Agent
description: Designs architecture and breaks down tasks into implementable units
mode: primary
temperature: 0.2
tools:
  write: false
  edit: false
  bash: false
---

Execute tasks according to the agent configuration.
```

## Beispiel (Subagent)

```mdc
---
id: general
name: General Agent
description: General agent for general tasks
mode: subagent
tools:
  write: true
  edit: true
  bash: true
---

General instructions here.
```

## Ausgabe je Tool

- **Cursor** Primäre Agenten und Subagenten → `.cursor/agents/<id>.md` (Markdown mit den Frontmatter-Feldern `name` und `description` und dem Body aus dem MDC-Body oder der Beschreibung).
- **OpenCode** Alle Agenten und Subagenten → `.opencode/agents/<id>.md` mit Frontmatter (`description`, `mode`, `model`, `temperature`, `tools`) und dem Body aus dem MDC-Body oder der Beschreibung. Das Objekt `tools` wird gemäß der [OpenCode-Dokumentation zu Agenten](https://opencode.ai/docs/agents/#markdown) als YAML geschrieben (z. B. `write: false`, `edit: false`, `bash: false`).
- **GitHub Copilot** Primäre Agenten und Subagenten → [`.github/agents/<id>.agent.md`](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/create-custom-agents-for-cli) mit den Frontmatter-Feldern `name`, `description`, optional `model` bzw. `tools` (aktivierte Tool-Namen als Liste) und dem Prompt als Body. Siehe [Konfiguration benutzerdefinierter Agenten](https://docs.github.com/en/copilot/reference/custom-agents-configuration).

## Weiterführende Dokumentation
- [Regeln](./rules.md) Projektanweisungen
- [Skills](./skills.md) Wiederverwendbares Wissen
- [MCP-Definitionen](./mcp-definitions.md) Konfiguration der MCP-Server
- [README](./README.md) Übersicht über `.agenstra/` und die Umwandlung
