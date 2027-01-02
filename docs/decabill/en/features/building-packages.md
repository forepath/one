<!-- nav: Building packages -->

# Building packages (Decabill)

A package adds something to Decabill without a change to Decabill itself. This page is for developers. To install a package, see [Packages](./packages.md).

## One file says everything

The package exports one description as its default export. Decabill reads it, checks it and connects everything.

```ts
import { defineDecabillContributor, domainRegistrar } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'acme',
  family: 'provider',
  displayName: 'Acme',
  apiVersion: 1,
  contributes: [domainRegistrar({ api: new AcmeClient(), credentials: ACME_CREDENTIALS, currency: 'EUR' })],
});
```

| Part                        | Meaning                                                                                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                       | Identifies the contributor in stored data. Small letters, digits and hyphens. It never changes                                                                       |
| `family`                    | `provider`, `addon`, `integrated` or `script`. Part of the addresses and of the names in the job log                                                                 |
| `apiVersion`                | The version of the interfaces that the contributor is written for                                                                                                    |
| `settings`                  | Settings for the administration. The values are read through the same object                                                                                         |
| `scopes`, `events`          | Permissions for access tokens, and events for webhooks, messages and emails                                                                                          |
| `entities`, `migrations`    | Own tables. Their names start with the prefix `billing_<key>_`                                                                                                       |
| `controllers`, `providers`  | Own addresses and classes, as in NestJS                                                                                                                              |
| `src/spec/openapi.yaml`     | Describes the addresses for the MCP server and the API documentation. The file is found by its place, so the registration does not name it                           |
| `jobs`, `queues`, `workers` | Work in the background                                                                                                                                               |
| `requires`, `optional`      | Other contributors. Without a required one, the contributor is left out. Write `onSameService('dns-manager')` if the customer needs both add-ons on the same service |
| `listens`                   | Events of Decabill or others that it reacts to, for example `listens('invoice.issued', InvoiceIssuedListener)`                                                       |
| `contributes`               | What it adds to Decabill                                                                                                                                             |

## What a package can add

| Contribution                                      | Adds                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------- |
| `cloudProvider`                                   | Servers of a cloud, also in Agenstra                                |
| `domainRegistrar`, `dnsProvider`                  | Domains and DNS zones                                               |
| `addon`                                           | An add-on that customers can have with a service                    |
| `serviceTab`, `navigationEntry`, `serviceSummary` | Where the add-on appears                                            |
| `charts`, `meters`                                | Values for the monitoring, and usage that can be billed             |
| `alertRules`, `alertDatasets`                     | What the Alerts add-on can watch                                    |
| `serviceConditions`, `customerTasks`              | Problems that appear in the action center and as tasks of customers |
| `quickSearch`                                     | Records that the quick search finds                                 |

## Pages in the console

A package can bring tabs, pages, texts and notices for the console. They are a library of their own, with one description as its default export:

```ts
import { defineDecabillContributorUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';

export default defineDecabillContributorUi({
  key: 'acme',
  displayName: () => $localize`:@@acme-name:Acme`,
  contributes: [serviceTabUi({ id: 'acme', load: () => import('./acme-tab.component').then((m) => m.AcmeTab) })],
});
```

- The console gives its own copies of Angular, NgRx, RxJS, the component library and the host interfaces to the package, so they exist only once. Everything else is part of the package.
- Build it with the same major and minor version of Angular as the console. Otherwise its pages are left out, and the Packages page says so.
- Texts are English in the code. Translations are in `src/i18n/messages.<language>.xlf`. If the language of the console is missing, English is used.

## Rules

- Import only from the host interfaces: the libraries `util-contributor-host`, `util-contributors` and the other `util` and `api` libraries of this repository. They can be used under a license of your choice.
- Data of Decabill comes through tokens, for example `@Inject(SERVICES) private readonly services: ServicesApi`.
- Every address says who may call it: `@UsersRoles` for administrators, `@SignedIn` for everyone who is signed in, or `@Public` with a reason. Decabill refuses the package otherwise. Public addresses also have to be in the description of the package.
- Names that exist already (permissions, events, settings, tables, addresses) are refused at the start.
- Never put secrets into events, messages or logs.

## Create the package

Build the library and put it into a package with a list of its files and, if you have a key, a signature. The commands are in `tools/release-integrity/README.md`, section "Contributor packages".

- The package contains its own dependencies. NestJS, TypeORM, RxJS, BullMQ, `class-validator`, `class-transformer` and the host interfaces come from Decabill.
- Packages with parts that have to be compiled during the installation need to ship them ready to use, because install scripts are not run.
