import type { McpServer } from '@modelcontextprotocol/server';

import { loadMcpSkill } from './agenstra-skill';

/**
 * Register this package's `lib/mcp/SKILL.md` as an MCP prompt + resource.
 */
export function registerMcpSkill(server: McpServer, skillStem: string, skillDir?: string): void {
  const skill = loadMcpSkill(skillStem, skillDir);
  const resourceUri = `skill://${skillStem}`;

  server.registerPrompt(skillStem, { description: skill.description }, async () => ({
    messages: [
      {
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: skill.body,
        },
      },
    ],
  }));

  server.registerResource(skillStem, resourceUri, { mimeType: 'text/markdown' }, async () => ({
    contents: [
      {
        uri: resourceUri,
        mimeType: 'text/markdown',
        text: skill.raw,
      },
    ],
  }));
}

/** @deprecated Use registerMcpSkill */
export const registerAgenstraSkillOnMcp = registerMcpSkill;
