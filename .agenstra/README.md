# Agenstra AI Context

This directory (`.agenstra/`) is the single source of truth for AI coding assistant context. It uses a tool-agnostic schema that can be transformed into configs for Cursor, OpenCode, GitHub Copilot, and others.

## Structure

- **metadata.json** – Project metadata (required: `version`, `appName`; optional: `description`)
- **rules/** – Instruction-based rules (`.mdc`)
- **commands/** – Reusable command definitions (`.command.mdc`)
- **skills/** – Reusable skill documentation (`.skill.mdc`)
- **agents/** – Primary agent configs (`.agent.mdc`: YAML frontmatter + body)
- **subagents/** – Subagent configs (`.subagent.mdc`: YAML frontmatter + body)
- **mcp-definitions/** – MCP server definitions (JSON); transformer emits Cursor/OpenCode/Copilot MCP config
- **overrides/** – Manual overrides (copied last, can overwrite generated content)

## Keeping it correct

- **Short:** rules that always load contain only what applies to every task. Everything else names the files it is for.
- **One source:** the table of folders in `rules/areas.mdc` is written from `tools/structure/layout.json` by `node tools/structure/check.mjs --update`.
- **Checked:** the structure check runs before every lint. Every file, generator, command, rule and skill that is named here has to exist. A test in `tools/ai` creates the files for all AI tools from this folder.
- **In the same commit:** whoever introduces or changes a pattern also updates its rule.

## Usage

The `@forepath/ai` tool turns `.agenstra/` into the files of each AI tool (`.cursor/`, OpenCode, GitHub Copilot): `npx nx g @forepath/ai:context --path=.`. Do not remove or overwrite existing `.cursor` contents when copying context manually.

**Overrides**: Files in `overrides/` are copied to the output directory after transformation, allowing you to manually override or extend generated content. The override structure mirrors the output structure (e.g., `overrides/.cursor/...` → `generated/.cursor/...`).
