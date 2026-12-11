<!-- nav: Befehle -->

# Befehle

Wiederverwendbare Slash-Befehle mit Prompts und optionaler Bindung an einen Agenten. Sie liegen als **MDC** (YAML-Frontmatter plus Body) in `.agenstra/commands/`.

## Zweck

Befehle definieren wiederholbare Abläufe (z. B. Refactoring, Testgenerierung, Code-Review), die Benutzer über ihren Namen auslösen. Der Transformer gibt sie im jeweils erwarteten Format aus (reines Markdown für Cursor, Markdown mit Frontmatter für OpenCode).

## Struktur

- **Ablageort**: `.agenstra/commands/`
- **Format**: MDC (`.command.mdc`) mit YAML-Frontmatter plus Body
- **Benennung**: Aussagekräftiger Name; der Dateiname ohne Endung ist der Befehlsschlüssel (z. B. `refactor.command.mdc` → Schlüssel `refactor`)

Der **Body** (der Inhalt unterhalb des Frontmatters) ist der **Prompt**-Text. Er kann Platzhalter wie `{{pattern}}` enthalten.

## Frontmatter (ausgewertete Eigenschaften)

Nur die folgenden Frontmatter-Felder werden ausgewertet; alle anderen werden ignoriert.

| Feld          | Typ    | Beschreibung                                                           |
| ------------- | ------ | ---------------------------------------------------------------------- |
| `id`          | string | Kennung des Befehls (optional; Standard ist der Dateiname ohne Endung) |
| `name`        | string | Anzeigename                                                            |
| `description` | string | Kurzbeschreibung für die Oberfläche                                    |
| `agent`       | string | Optionale Agent-ID (OpenCode)                                          |
| `model`       | string | Optionales abweichendes Modell (OpenCode)                              |

## Beispiel

```mdc
---
id: refactor-to-pattern
name: Apply Pattern Refactor
description: Refactor code to use a specific pattern
agent: architect
---

Refactor this code to use the {{pattern}} pattern. Follow the rules in #rules/architecture.mdc
```

## Ausgabe je Tool

- **Cursor** Eine `.md`-Datei pro Befehl unter `.cursor/commands/` (reines Markdown: Titel, Beschreibung, Prompt).
- **OpenCode** Eine `.md`-Datei pro Befehl unter `.opencode/commands/` mit YAML-Frontmatter (`description`, `agent`, `model`).
- **GitHub Copilot** Für Copilot erzeugt der Transformer keine Befehle. Konfigurieren Sie Prompts oder Anweisungen für Copilot bei Bedarf separat.

## Weiterführende Dokumentation

- [Agenten](./agents.md) Für OpenCode (und Cursor, sofern unterstützt) über `agent` auf einen Agenten verweisen
- [README](./README.md) Übersicht über `.agenstra/` und die Umwandlung
