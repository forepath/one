<!-- nav: Building packages -->

# Building packages (Agenstra)

A package adds something to Agenstra without a change to Agenstra itself. This page is for developers. To install a package, see [Packages](./packages.md).

## One file says everything

The package exports one description as its default export. Agenstra reads it, checks it and connects everything.

```ts
import { cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

export default defineContributor({
  key: 'acme',
  family: 'provider',
  displayName: 'Acme',
  apiVersion: 1,
  contributes: [cloudProvider(ACME_CLOUD)],
});
```

| Part                        | Meaning                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `key`                       | Identifies the contributor in stored data. Small letters, digits and hyphens. It never changes                                             |
| `family`                    | `provider`. Part of the addresses and of the names in the job log                                                                          |
| `apiVersion`                | The version of the interfaces that the contributor is written for                                                                          |
| `settings`                  | Settings for the administration. The values are read through the same object                                                               |
| `scopes`, `events`          | Permissions for access tokens, and events for webhooks, messages and emails                                                                |
| `entities`, `migrations`    | Own tables. Their names start with the key                                                                                                 |
| `controllers`, `providers`  | Own addresses and classes, as in NestJS                                                                                                    |
| `src/spec/openapi.yaml`     | Describes the addresses for the MCP server and the API documentation. The file is found by its place, so the registration does not name it |
| `jobs`, `queues`, `workers` | Work in the background                                                                                                                     |
| `requires`, `optional`      | Other contributors. Without a required one, the contributor is left out                                                                    |
| `listens`                   | Events of Agenstra or others that it reacts to, for example `listens('ticket.created', TicketCreatedListener)`                             |
| `contributes`               | What it adds to Agenstra                                                                                                                   |

What packages can add:

| Function                 | Adds                                                                                               | Application      |
| ------------------------ | -------------------------------------------------------------------------------------------------- | ---------------- |
| `cloudProvider`          | A cloud for workspaces. The same package also works in Decabill                                    | Agent controller |
| `aiAssistant`            | An AI assistant that works in the environments: turns, models, questions, terminals, configuration | Agent manager    |
| `chatFilter`             | A filter that every chat message passes through                                                    | Agent manager    |
| `assistantConfiguration` | The configuration of an assistant: what environments get of it, and what other areas ask about it  | Agent controller |
| `searchRecords`          | Records of the package that the search finds                                                       | Agent controller |
| `browserPage`            | An address outside `/api` that answers with a page, for example after a sign-in                    | Agent controller |

`aiAssistant` and `chatFilter` come from `@forepath/agenstra/backend/util-contributor-host`. The type of a filter is the key of the contributor or starts with it. Use `defineAgenstraContributor` from the same library to get these checks while you write. List such a package in `AGENSTRA_CONTRIBUTORS` of the agent manager.

## Pages in the console

A package can bring pages, texts and notices for the console. They are a library of their own, with one description as its default export:

```ts
import { defineAgenstraContributorUi, toolCallUi } from '@forepath/agenstra/frontend/util-contributor-host';

export default defineAgenstraContributorUi({
  key: 'acme',
  displayName: () => $localize`:@@acme-name:Acme`,
  contributes: [toolCallUi(ACME_TOOL_CALLS)],
});
```

`routes` names the pages, with their place in the navigation. What a package can add with `contributes`:

| Function                   | Adds                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `assistantConfigurationUi` | The dialog with the configuration of an assistant for a workspace or an environment |
| `slashCommandsUi`          | Commands that the chat suggests                                                     |
| `toolCallUi`               | Names, icons and views for the tools of an assistant in the chat                    |

- The console gives its own copies of Angular, NgRx, RxJS, the component library and the host interfaces to the package, so they exist only once. Everything else is part of the package.
- Build it with the same major and minor version of Angular as the console. Otherwise its pages are left out, and the Packages page says so.
- Texts are English in the code. Translations are in `src/i18n/messages.<language>.xlf`. If the language of the console is missing, English is used.

## Rules

- Import only from the host interfaces: the libraries `util-contributor-host`, `util-contributors` and the other `util` and `api` libraries of this repository. They can be used under a license of your choice.
- Data of Agenstra comes through tokens, for example `@Inject(TICKETS) private readonly tickets: TicketsApi`.
- Every address says who may call it: `@UsersRoles` for administrators, `@SignedIn` for everyone who is signed in, or `@Public` with a reason. Agenstra refuses the package otherwise. Public addresses also have to be in the description of the package.
- Names that exist already (permissions, events, settings, tables, addresses) are refused at the start.
- Never put secrets into events, messages or logs.

## Create the package

Build the library and put it into a package with a list of its files and, if you have a key, a signature. The commands are in `tools/release-integrity/README.md`, section "Contributor packages".

- The package contains its own dependencies. NestJS, TypeORM, RxJS, BullMQ, `class-validator`, `class-transformer` and the host interfaces come from Agenstra.
- Packages with parts that have to be compiled during the installation need to ship them ready to use, because install scripts are not run.
