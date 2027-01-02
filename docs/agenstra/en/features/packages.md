<!-- nav: Packages -->

# Packages (Agenstra)

Agenstra can be extended with packages that an operator installs next to the application, for example for another cloud provider. Every package is checked before it runs. The Packages page shows administrators what is installed, who has signed it, and which packages wait for a decision.

## Access

| Surface       | Path / rule                                                 |
| ------------- | ----------------------------------------------------------- |
| Console       | `/packages`, in the area System. Only administrators see it |
| REST          | `/admin/packages`                                           |
| Access tokens | Not possible. Only a signed-in person can confirm a package |
| AI tools      | Not available through the MCP server                        |

## What a package can add

- Cloud providers for new servers
- CI/CD pipelines for [deployments](./deployment.md)
- Imports of tickets and knowledge
- Agent types and chat filters, in the agent manager
- Pages of the console

## Install a package

1. Put the package below the folder in `DYNAMIC_PROVIDER_PLUGIN_PATH`, or let the application install it at the start with `DYNAMIC_PROVIDER_PLUGIN_INSTALL`. Its install scripts are not run.
2. Add it to `AGENSTRA_CONTRIBUTORS`, by its npm name or as `file:<folder>`. Separate several packages with commas.
3. Restart all processes of the agent controller.

Packages with AI assistants or chat filters belong to the agent manager. Set the same variables there and restart it. It has no Packages page: a package without a trusted signature needs its checksum in `AGENSTRA_CONTRIBUTORS_CONFIRMED`.

The names of packages start with `@agenstra/` or `@forepath/`.

## Check before the start

| Status                  | Signed with                                        | Loaded                    |
| ----------------------- | -------------------------------------------------- | ------------------------- |
| Official                | Our key, which is built into the application       | Yes, marked "Official"    |
| Trusted by the operator | A key in `CONTRIBUTOR_TRUSTED_KEYS`                | Yes, without a mark       |
| Unknown or changed      | No key, an unknown key, or files that do not match | Only after a confirmation |

A package runs inside the application. It can read and change all data, and the access checks do not limit it. A signature proves who made a package, not that it is free of errors. Only allow packages of publishers you trust.

A package with a problem never stops the application. It is left out, and the page and the log say why.

## Confirm a package

Open the menu of the package and choose **Confirm**. The dialog names the signature, every address that the package opens without sign-in, and the checksum. After you allow the package, it is loaded with the next restart.

- The confirmation is valid for exactly these files. A new version or a changed file asks again.
- The log notes who has confirmed which package, and when.
- For automatic installations, put the checksum into `AGENSTRA_CONTRIBUTORS_CONFIRMED`. The log shows it when a package waits.

## Pages of packages

A package can add pages to the console. Nothing has to be installed in the console for that. Its server fetches the files from the agent controller, checks them against the signed list, and serves them from its own address. New pages appear within a minute after the restart of the agent controller, as soon as the browser reloads the console.

Pages that were built for another version of the console are left out. The Packages page then says so, and everything else keeps working.

The address of the agent controller comes from `console.urls.restApi` in the runtime configuration. If the server of the console reaches it under another address, set `CONSOLE_PARTS_API_URL`, for example `http://agent-controller:3100/api`.

## Delete the data of a removed package

When a package is removed from the configuration, its data stays in the database. So nothing is lost if it comes back later. Whoever runs the installation can delete the data for good. First let the command show what is there:

```bash
docker exec <container of the agent controller> node main.js removed-contributors
```

The list names each removed package with its tables and the number of rows. Make a backup of the database, then delete the data of one package with its key:

```bash
docker exec <container of the agent controller> node main.js removed-contributors <key> --delete
```

The agent managers have databases of their own. Run the command there as well if the package was used in them:

```bash
docker exec <container of the agent manager> bash -c '. "$NVM_DIR/nvm.sh" && node main.js removed-contributors'
```

The command never touches data of installed packages and of the application itself. If a table of somebody else still points to this data, nothing is deleted and the command names the reason.

## Variables

| Variable                          | Meaning                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------ |
| `AGENSTRA_CONTRIBUTORS`           | Packages to load, separated by commas                                                      |
| `AGENSTRA_CONTRIBUTORS_CONFIRMED` | Checksums (SHA-256) of packages without a trusted signature that may run                   |
| `CONTRIBUTOR_TRUSTED_KEYS`        | Public keys (PEM, one after the other) of publishers whose packages run without a question |
| `CONSOLE_PARTS_API_URL`           | Console only: address of the agent controller for the server of the console                |

## Packages in the older variables

Packages in the `DYNAMIC_*` variables keep running, see [Dynamic provider plugins](./dynamic-provider-plugins.md). They are checked too, and the page shows a warning until someone confirms them.

Developers find out how to write a package in [Building packages](./building-packages.md).
