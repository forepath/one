import { McpServer } from '@modelcontextprotocol/server';

import { COMMANDS } from './commands.mjs';

const answer = (value, isError = false) => ({
  content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
  ...(isError ? { isError } : {}),
});

export const toolNameOf = (command) => `e2e_${command.replaceAll('-', '_')}`;

/** Every command as a tool. Calls run one after another, because they share the files and the browser. */
export function createE2eMcpServer(e2e) {
  const server = new McpServer({ name: 'e2e', version: '1.0.0' });
  let last = Promise.resolve();

  for (const [name, { description, input, run }] of Object.entries(COMMANDS)) {
    server.registerTool(
      toolNameOf(name),
      { description, inputSchema: input },
      (values) => {
        const result = last.then(async () => {
          try {
            return answer(await run(e2e, values));
          } catch (error) {
            return answer({ error: error.message }, true);
          } finally {
            await e2e.stop();
          }
        });

        last = result.catch(() => undefined);

        return result;
      },
    );
  }

  return server;
}
