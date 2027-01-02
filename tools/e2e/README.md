# End-to-end tools

Tools to try out the local applications from outside, as a person in the browser and as a client of the API. There are only tools here. The cases themselves are never stored in Git, they belong into `.e2e/cases`, which Git ignores.

```bash
node tools/e2e/e2e.mjs check decabill                        # what runs, and how to start the rest
node tools/e2e/e2e.mjs user decabill admin                   # temporary user, returns the name of the session
node tools/e2e/e2e.mjs request <session> GET /offers
node tools/e2e/e2e.mjs create <session> /offers '{ … }'      # deleted again by clean-up
node tools/e2e/e2e.mjs page <session> /offers                # text, picture and errors of a page
node tools/e2e/e2e.mjs record before <session> "GET /offers" /offers
node tools/e2e/e2e.mjs compare before after
node tools/e2e/e2e.mjs run my-case.mjs
node tools/e2e/e2e.mjs clean-up                              # always at the end
```

AI agents get the same commands as tools of the MCP server `e2e`.

| Part        | What it does                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Environment | Checks that the needed applications run. It never starts or stops one, because it may belong to somebody else                                    |
| Sessions    | Temporary users per product, role and tenant. One sign-in, also with the code from the email, serves API and browser. Blocked users are replaced |
| Test data   | Created through the API, so all rules of the product apply                                                                                       |
| Simulators  | Play cloud providers, registrars and payment providers, so nothing is ordered                                                                    |
| Recording   | API answers and pages before and after a change. Ids and times do not count as a difference                                                      |
| Clean-up    | A journal knows everything that was created, also after a crash. What cannot be removed is reported and stays in the journal                     |

Only local addresses are allowed. Another one has to be named in `E2E_ALLOW_HOST`. Passwords and tokens of the temporary users are only in `.e2e/sessions.json`, which only the own user can read.

## A case

```js
// .e2e/cases/offer.mjs
import assert from 'node:assert/strict';

import { e2eCase } from '../../tools/e2e/case.mjs';

await e2eCase(async (e2e) => {
  const { name } = await e2e.user({ product: 'decabill', role: 'admin' });
  const { body } = await e2e.request(name, 'GET', '/offers');

  assert.ok(Array.isArray(body));
});
```

## A simulator

```js
// .e2e/cases/provider.mjs
import { simulate } from '../../tools/e2e/simulate.mjs';

await simulate({
  state: { servers: [] },
  routes: {
    'GET /v1/servers': ({ state }) => ({ servers: state.servers }),
    'POST /v1/servers': ({ body, state }) => {
      const server = { id: state.servers.length + 1, name: body.name };

      state.servers.push(server);

      return { status: 201, body: { server } };
    },
  },
});
```

`E2E_SIMULATOR_PORT=8900 node .e2e/cases/provider.mjs` starts it on this computer. A request without a route gets the answer 501, so a missing part shows up at once.

Some products call the other system under a fixed name. For that, `createCertificate` and `createComposeOverride` in `lib/simulator.mjs` write a certificate and a Compose file that puts the simulator into the network of the backend under exactly that name. Using it restarts the backend containers, so only whoever owns them does that.

Tests: `npx nx test e2e-tools`.
