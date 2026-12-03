import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { getGeneratorSchema, listGenerators, resolveWorkspaceRoot } from './generators-meta';
import { registerMcpSkill } from './register-skill';
import { runGenerate } from './run-generate';

function textResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: 'text' as const, text: JSON.stringify({ error: message }, null, 2) }],
    isError: true,
  };
}

/**
 * Build the @forepath/code MCP server (list / schema / generate + skill prompt/resource).
 * Served by `serveStdio` in `mcp.ts`, which speaks both 2026-07-28 and 2025-era protocol revisions.
 */
export function createCodeMcpServer(): McpServer {
  const server = new McpServer({
    name: 'code',
    version: '1.0.0',
  });

  registerMcpSkill(server, 'code');

  server.registerTool(
    'code_list_generators',
    { description: 'List @forepath/code Nx generators (backend, frontend, lib, domain, mcp, …) with descriptions.' },
    async () => {
      try {
        return textResult({
          generators: listGenerators().map((g) => ({
            name: g.name,
            description: g.description,
          })),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'code_generator_schema',
    {
      description: 'Return the JSON schema for one @forepath/code generator. Read this before calling code_generate.',
      inputSchema: z.object({
        generator: z.string().describe('Generator name, e.g. backend, frontend, lib, domain'),
      }),
    },
    async ({ generator }) => {
      try {
        return textResult(getGeneratorSchema(generator));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'code_generate',
    {
      description:
        'Run nx generate @forepath/code:<generator>. Mutating runs require confirm=true. Use dryRun=true to preview. Prefer code_generator_schema first. Note: init is heavyweight.',
      inputSchema: z.object({
        generator: z.string().describe('Generator name from code_list_generators'),
        options: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('Generator options as key/value pairs (mapped to --flag=value)'),
        confirm: z.boolean().optional().describe('Must be true to apply changes (ignored when dryRun=true)'),
        dryRun: z.boolean().optional().describe('Pass --dry-run to Nx (no file writes)'),
      }),
    },
    async ({ generator, options, confirm, dryRun }) => {
      try {
        const result = runGenerate({
          generator,
          options,
          confirm: confirm === true,
          dryRun: dryRun === true,
          workspaceRoot: resolveWorkspaceRoot(),
        });
        if (result.skipped) {
          return {
            ...textResult(result),
            isError: true,
          };
        }
        return result.ok ? textResult(result) : { ...textResult(result), isError: true };
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}
