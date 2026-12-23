# decabill-shared-util-app-store

Template format of the Decabill Application Store, shared by the billing manager and the billing console (browser
safe: no Node built-ins). It covers the repository index, application manifests, the value expressions
(`${env.X}`, `${http.web.fqdn}`, `${dep.postgres.HOST}` and so on), `.env` rendering, the compose policy lint and the
compose renderer. Signature verification and git fetching live in the billing manager.

## Running unit tests

`npx jest -c libs/domains/decabill/shared/util-app-store/jest.config.cts --maxWorkers=1`
