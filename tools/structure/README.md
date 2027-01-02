# Structure

`layout.json` is the one description of how areas and contributors are built: folders, file endings, required files, limits, and who may use whom. Four readers use it, so they cannot drift apart:

| Reader                        | Uses it for                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| Lint (`eslint.patterns.mjs`)  | Errors in the editor: place, name, content and dependencies of a file                |
| Structure check (`check.mjs`) | What a rule for one file cannot see: missing tests and files, empty folders, circles |
| Generators (`tools/code`)     | New areas, contributors and files in the right place                                 |
| Rules in `.agenstra`          | The list of folders and patterns for people and AI agents                            |

```bash
node tools/structure/check.mjs            # check all libraries, about two seconds
node tools/structure/check.mjs --update   # record that old libraries have fewer violations
```

The check runs before every `lint`, so also in the pull request check.

## Rules for AI agents

The check also reads `.agenstra`. Every file, generator, Nx command, rule and skill that is named there has to exist, and the rules that always load stay short. The table of folders in the rule `areas` is written by `--update`.

## Migrated code

Everything below `libs/domains/<domain>/areas/` and `libs/domains/<domain>/contributors/` has to follow the layout completely. Every message says what to do.

A new kind of folder or ending is added to `layout.json` first. There it is reviewed once and then applies everywhere.

An exception also belongs there, with a reason, and not into a comment that switches off a rule:

```json
"exceptions": {
  "libs/domains/decabill/areas/pricing/backend/src/constants/countries.constants.ts": {
    "lines": "Generated list of countries"
  }
}
```

Who may import whom is in `eslint.dep-constraints.json`, with the tags that the generator sets:

| Kind                    | May import                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| Application             | Areas, contributors and everything below                                                     |
| Area (`type:area`)      | `api` parts of other areas and contributors, shared libraries, and for now the old libraries |
| Contributor             | The host API (`util-contributor-host`), shared helpers and components, `api` parts           |
| `api` part (`type:api`) | Other `api` parts and shared helpers                                                         |

## New code

```bash
npx nx g @forepath/code:area offers --domain=decabill --parts=backend,console,api
npx nx g @forepath/code:contributor acme --domain=decabill --parts=backend --family=provider
npx nx g @forepath/code:file service offer-issue --library=libs/domains/decabill/areas/offers/backend
npx nx lint decabill-area-offers-backend --fix   # also enters used packages in package.json
```

The file generator knows `client`, `component`, `controller`, `dto`, `entity`, `events`, `guard`, `job`, `listener`, `migration`, `page`, `repository`, `service`, `api-service`, `state`, `types`, `utils`, `webhook` and `worker`. It creates the file, its test and the entry in the registration.

## Old code

Libraries that are not migrated yet are only counted. `known-violations.json` holds the number of violations per library and pattern. A number may fall, but never rise:

- **It rose:** new code does not follow the pattern. Change the new code.
- **It fell:** record it with `--update`, and commit the file together with the change.

A migrated library has no entry. When the last one is gone, the file and the counting are deleted.
