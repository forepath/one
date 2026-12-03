import * as path from 'path';

import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { readContext } from '../../reader';
import { transform } from '../../transform';
import { listToolNames } from '../../transformers';
import type { ToolName } from '../../types';
import { validateContext } from '../../validator';

import { registerMcpSkill } from './register-skill';
import { summarizeContext } from './summarize-context';
import { resolveAgenstraDir, resolveWorkspaceRoot } from './workspace';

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

const agenstraPathSchema = z
  .string()
  .optional()
  .describe('Path to .agenstra or its parent directory (default: workspace .agenstra)');

/**
 * Build the @forepath/ai MCP server (validate / read / transform `.agenstra` + skill prompt/resource).
 * Served by `serveStdio` in `mcp.ts`, which speaks both 2026-07-28 and 2025-era protocol revisions.
 */
export function createAiMcpServer(): McpServer {
  const toolNames = listToolNames() as [ToolName, ...ToolName[]];
  const server = new McpServer({
    name: 'ai',
    version: '1.0.0',
  });

  registerMcpSkill(server, 'ai');

  server.registerTool(
    'ai_list_tools',
    { description: 'List supported @forepath/ai transform targets (cursor, opencode, github-copilot).' },
    async () => {
      try {
        return textResult({ tools: listToolNames() });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'ai_validate',
    {
      description: 'Read and validate workspace .agenstra context. Returns validation results without writing files.',
      inputSchema: z.object({ agenstraPath: agenstraPathSchema }),
    },
    async ({ agenstraPath }) => {
      try {
        const agenstraDir = resolveAgenstraDir(resolveWorkspaceRoot(), agenstraPath);
        const context = readContext(agenstraDir);
        const validation = validateContext(context);

        return textResult({
          agenstraDir,
          success: !validation.some((v) => v.level === 'error'),
          validation,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'ai_read_context',
    {
      description: 'Structured summary of .agenstra (metadata, ids, counts) without dumping rule/skill/command bodies.',
      inputSchema: z.object({ agenstraPath: agenstraPathSchema }),
    },
    async ({ agenstraPath }) => {
      try {
        const agenstraDir = resolveAgenstraDir(resolveWorkspaceRoot(), agenstraPath);
        const context = readContext(agenstraDir);

        return textResult({
          agenstraDir,
          summary: summarizeContext(context),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'ai_transform',
    {
      description:
        'Transform .agenstra into tool configs (Cursor / OpenCode / GitHub Copilot). dryRun defaults to true — set dryRun=false to write files.',
      inputSchema: z.object({
        targets: z.array(z.enum(toolNames)).optional().describe('Transform targets (default: all supported tools)'),
        outputDir: z.string().optional().describe('Base output directory (default: workspace root ".")'),
        dryRun: z.boolean().optional().describe('If true (default), do not write files; return planned results only'),
        agenstraPath: agenstraPathSchema,
        strictValidation: z.boolean().optional().describe('Fail on validation errors (default true)'),
      }),
    },
    async ({ targets, outputDir, dryRun, agenstraPath, strictValidation }) => {
      try {
        const workspaceRoot = resolveWorkspaceRoot();
        const agenstraDir = resolveAgenstraDir(workspaceRoot, agenstraPath);
        const source = path.dirname(agenstraDir);
        const result = transform({
          source,
          target: targets && targets.length > 0 ? targets : listToolNames(),
          outputDir: outputDir ?? workspaceRoot,
          dryRun: dryRun !== false,
          strictValidation: strictValidation !== false,
        });

        return textResult({
          agenstraDir,
          dryRun: dryRun !== false,
          ...result,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}
