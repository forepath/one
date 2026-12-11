<!-- nav: Regeln -->

# Regeln

Projektweite Anweisungen für KI-Agenten: Coding-Standards, Architektur, Tests und Sicherheit. Sie liegen als **MDC** (`.mdc`) in `.agenstra/rules/`.

## Zweck

Rules liefern dauerhaften Kontext, damit die KI die Konventionen Ihres Projekts einhält. Sie werden in werkzeugspezifische Formate umgewandelt (Cursor `.mdc`, zusammengeführte OpenCode-Datei `AGENTS.md`, Repository-Anweisungen für GitHub Copilot).

## Struktur

- **Ablageort**: `.agenstra/rules/`
- **Format**: MDC (`.mdc`) mit YAML-Frontmatter plus Body
- **Benennung**: Beliebiger aussagekräftiger Name (z. B. `coding-standards.mdc`, `architecture.mdc`, `testing.mdc`, `security.mdc`)

Jede Datei ist ein eigenständiges Dokument. Der Transformer verwendet den **Dateinamen ohne Endung** (ohne `.mdc`) als Schlüssel der Rule. Der **Body** (der Inhalt unterhalb des Frontmatters) ist der Inhalt der Rule, den die Transformer ausgeben.

## Frontmatter (Metadaten)

Optionale Metadaten zwischen `---` werden eingelesen und von den Transformern verwendet.

| Feld          | Typ      | Beschreibung                                                                                                                                                                                                                 |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | string   | Optionale Kennung (der Schlüssel ist der Dateiname ohne Endung)                                                                                                                                                              |
| `name`        | string   | Optionaler Anzeigename                                                                                                                                                                                                       |
| `description` | string   | Optionale Kurzbeschreibung (von Cursor verwendet; sonst aus dem Inhalt abgeleitet)                                                                                                                                           |
| `globs`       | string[] | Glob-Muster für den Geltungsbereich nach Datei bzw. Pfad. **Cursor**: „Apply to Specific Files“. **GitHub Copilot**: pfadspezifische Anweisungen (applyTo wird aus den Globs erzeugt). Standard: `[]` (gesamtes Repository). |
| `alwaysApply` | boolean  | Bei `true` gilt die Rule immer (Cursor: „Always Apply“). Bei `true` wird `globs` als `['**']` angenommen, sodass GitHub Copilot die Rule für das gesamte Repository anwendet. Standard: `false`.                             |

## Hinweise zum Inhalt

- **Fokussiert** Ein Thema pro Datei (z. B. Coding-Standards, Architektur, Tests).
- **Umsetzbar** Konkrete Anweisungen statt vager Empfehlungen.
- **Stabil** Keinen Code duplizieren; verweisen Sie stattdessen auf maßgebliche Beispiele oder Dokumentation.

## Beispiele

### Einfache Rule (für das gesamte Repository)

```mdc
---
id: coding-standards
name: Coding Standards
description: Conventions, structure, and error handling
---

# Coding Standards

## Conventions

- Use strict mode where the language supports it
- Prefer immutability; avoid unnecessary mutation
- Use consistent indentation (document in project README)

## Structure

- Keep business logic in a dedicated layer
- Mirror test layout to source layout where possible
```

### Cursor: Rule mit „Always Apply“

```mdc
---
id: project-conventions
name: Project Conventions
alwaysApply: true
---

# Project Conventions

Always follow these conventions in all code.
```

### Dateispezifische Rule (Cursor und GitHub Copilot)

Rules mit `globs` gelten nur für passende Dateien. Cursor verwendet sie für „Apply to Specific Files“; GitHub Copilot erzeugt daraus pfadspezifische `.instructions.md`-Dateien, deren `applyTo` aus denselben Globs generiert wird.

```mdc
---
id: typescript-standards
name: TypeScript Standards
globs: ["**/*.ts", "**/*.tsx"]
---

# TypeScript Standards

TypeScript-specific conventions and patterns.
```

## Ausgabe je Tool

- **Cursor** Eine `.mdc`-Datei pro Rule unter `.cursor/rules/` mit Frontmatter (`description`, `globs`, `alwaysApply`). Rules mit gesetztem `globs` werden als „Apply to Specific Files“ konfiguriert, Rules mit `alwaysApply: true` als „Always Apply“.
- **OpenCode** Alle Rules werden in einer einzigen Datei `AGENTS.md` (Projektanweisungen) zusammengeführt. `globs` und `alwaysApply` werden ignoriert.
- **GitHub Copilot** Rules ohne `globs`, mit leerem `globs` oder mit `globs: ['**']` (z. B. durch `alwaysApply: true`) werden in `.github/copilot-instructions.md` zusammengeführt. Rules mit anderen `globs` werden als pfadspezifische Dateien `.github/instructions/<name>.instructions.md` ausgegeben; `applyTo` wird aus den `globs` der Rule erzeugt (kommagetrennt).

## Weiterführende Dokumentation

- [Agenten](./agents.md) Agenten können auf Rules verweisen
- [README](./README.md) Übersicht über `.agenstra/` und die Umwandlung
