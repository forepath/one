# @forepath/code

Nx generators for scaffolding applications and libraries in the monorepo. Generators follow the workspace domain conventions and place applications under `apps/<domain>/` with Nx project names such as `agenstra-backend-agent-manager` or `forepath-frontend-landingpage`.

## Generators

Run any generator with `nx generate @forepath/code:GENERATOR_NAME [options]`. All generators are interactive when options are omitted.

Application generators accept a **domain** option (for example `agenstra`, `forepath`, or `shared`). The domain selects the folder under `apps/` and the Nx project name prefix. Create new domains first with the `domain` generator when needed.

### area and contributor

Create the libraries of one area (a business topic that always belongs to the product) or one contributor (something that can be left out) in the fixed structure of `tools/structure/layout.json`, with registration, test setup, lint rules, README and license.

**Options:**

- **key** (required) – Lower case with hyphens, such as `offers`. It is stored at customers, so it never changes
- **domain** (required) – Product domain. Contributors can also use `shared`
- **parts** – Comma-separated: `backend`, `console`, `api`. In Agenstra `controller` and `manager` instead of `backend`
- **family** – Contributors only: `provider`, `addon`, `integrated` or `script` (default: `addon`)
- **license** – `agpl` (default), `busl` or `source-available`. All generators that create a project have this option.
  The `api` part of an area or contributor is always `agpl`, because other parts of the product build on it
- **description** – One sentence for the README

```bash
nx generate @forepath/code:area offers --domain=decabill --parts=backend,console,api
nx generate @forepath/code:contributor antivirus --domain=decabill --family=addon
```

### file

Creates one file of an area or contributor in its folder, with its test and the entry in the registration. Kinds: `client`, `component`, `controller`, `dto`, `entity`, `events`, `guard`, `job`, `listener`, `migration`, `page`, `repository`, `service`, `api-service`, `state`, `types`, `utils`, `webhook`, `worker`.

**Options:**

- **kind**, **name** (required) – Kind of file, and its name without ending
- **library** (required) – Folder or Nx name of the library
- **topic** – Subfolder that groups a topic, such as `bank-import`

```bash
nx generate @forepath/code:file service offer-issue --library=libs/domains/decabill/areas/offers/backend
```

### backend

Creates a new NestJS backend application at `apps/<domain>/backend-<name>`.

- **name** (required) – Application name without the `backend-` prefix
- **domain** (default: `agenstra`) – Product domain folder and Nx project prefix
- **protected** (default: `true`) – Enable authenticated routes

```bash
nx generate @forepath/code:backend agent-manager --domain=agenstra
nx generate @forepath/code:backend billing-api --domain=forepath --protected=false
```

### frontend

Creates a new Angular frontend application at `apps/<domain>/frontend-<name>`.

- **name** (required) – Application name without the `frontend-` prefix
- **domain** (default: `agenstra`) – Product domain folder and Nx project prefix
- **prefix** (default: `app`) – Component/selector prefix
- **ui** (default: `bootstrap`) – UI stack: `bootstrap` or `none`
- **protected** (default: `true`) – Enable authenticated routes
- **localization** (default: `true`) – Enable i18n
- **ssr** (default: `true`) – Enable server-side rendering

```bash
nx generate @forepath/code:frontend landingpage --domain=forepath --prefix=app --ui=bootstrap
nx generate @forepath/code:frontend portal --domain=agenstra --ui=none --no-ssr
```

### native

Creates a new Electron desktop application at `apps/<domain>/native-<name>` that bundles an existing domain frontend SSR server.

- **name** (required) – Application name without the `native-` prefix
- **domain** (default: `agenstra`) – Product domain folder and Nx project prefix
- **frontendProject** (optional) – Frontend Nx project to bundle (defaults to `<domain>-frontend-<name>`)
- **title** (optional) – Desktop window title

```bash
nx generate @forepath/code:native agent-console --domain=agenstra
nx generate @forepath/code:native agent-console --domain=agenstra --frontendProject=agenstra-frontend-agent-console
```

### keycloak-theme

Creates a new Keycloakify-based Keycloak theme (Angular) at `apps/<domain>/keycloak-theme-<name>`.

- **name** (required) – Theme/application name
- **domain** (default: `shared`) – Product domain folder and Nx project prefix
- **prefix** (default: `app`) – Component prefix

```bash
nx generate @forepath/code:keycloak-theme platform --domain=shared
```

### domain

Creates a new domain with placeholder index files for backend, frontend, keycloak, and shared.

- **name** (required) – Domain name
- **prefix** (default: `@domain`) – Import/package prefix

```bash
nx generate @forepath/code:domain payments --prefix=@forepath
```

### lib

Creates a new library (feature, data-access, ui, or util) under a given domain and scope. For business code use `area` or `contributor` instead.

- **domain** (required) – Domain name
- **scope** (required) – `frontend`, `backend`, `keycloak`, or `shared`
- **type** (required) – `data-access`, `feature`, `ui`, or `util`
- **name** (required) – Library name
- **baseGenerator** (required) – Base Nx library generator: `js`, `node`, or `angular`

```bash
nx generate @forepath/code:lib --domain=payments --scope=frontend --type=feature --name=checkout --baseGenerator=angular
```

### mcp

Creates a new MCP (Model Context Protocol) server project at `apps/<domain>/mcp-<name>`. The scaffold uses
`@modelcontextprotocol/server` v2 (`registerTool` + `serveStdio`), so it serves MCP 2026-07-28 and 2025-era clients.

- **name** (required) – Server/project name
- **domain** (default: `shared`) – Product domain folder and Nx project prefix
- **protected** (default: `true`) – Enable authenticated routes

```bash
nx generate @forepath/code:mcp devkit --domain=shared
```

### init

Initializes the repository for use with AI agents (e.g. adds or configures agent-related structure). No options.

```bash
nx generate @forepath/code:init
```

## MCP server

Local stdio MCP for agents (no CI job). Launch via `nx run code:mcp` or `node tools/code/mcp-run.cjs`.
Built on `@modelcontextprotocol/server` v2 with `serveStdio`: speaks MCP 2026-07-28 (stateless, `server/discover`) and the 2025-era revisions (`initialize` handshake, 2024-11-05 to 2025-11-25).

| Tool                    | Purpose                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| `code_list_generators`  | Names + descriptions                                                                            |
| `code_generator_schema` | JSON schema for one generator                                                                   |
| `code_generate`         | Run `nx generate @forepath/code:<name>` (`confirm=true` required to mutate; `dryRun` supported) |

Registered in `.agenstra/mcp-definitions/code.mcp.json`. Prefer MCP when available; otherwise use `nx generate` as below. Skill: `tools/code/src/lib/mcp/SKILL.md` (MCP prompt/resource).

## Building and testing

- `nx build code` – build the library
- `nx test code` – run unit tests
- `nx run code:mcp` – start the MCP server (builds on demand if dist is missing)

## Exports

Generators remain the primary surface (`nx generate @forepath/code:...`). The package also exports MCP helpers: `listGenerators`, `getGeneratorSchema`, `runGenerate`.
