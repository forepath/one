import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import {
  KnowledgeGraphIndex,
  collectImpactPaths,
  computeImpact,
  findMentions,
  recipeR1,
  recipeR2,
  recipeR3,
  recipeR5,
  resolveGraphJsonPath,
  resolveWorkspaceRoot,
} from '../query';
import { registerMcpSkill } from './register-skill';

function loadIndex(graphPath?: string): KnowledgeGraphIndex {
  const workspaceRoot = resolveWorkspaceRoot(process.cwd());
  const jsonPath = resolveGraphJsonPath(workspaceRoot, graphPath);
  return KnowledgeGraphIndex.fromFile(jsonPath);
}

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
 * Build the knowledge-graph MCP server (tools + skill prompt/resource).
 * Served by `serveStdio` in `mcp.ts`, which speaks both 2026-07-28 and 2025-era protocol revisions.
 */
export function createGraphMcpServer(): McpServer {
  const server = new McpServer({
    name: 'knowledge-graph',
    version: '1.0.0',
  });

  registerMcpSkill(server, 'graph');

  server.registerTool(
    'graph_r1',
    {
      description:
        'Recipe R1: blast radius for an Nx project (deps, contains by type, endpoints/channels, docs, injects/provides). List fields are truncated samples — use endpointCount/channelCount/documentCount/containsTotals and read samples.note/caps. Prefer over grepping graph.json.',
      inputSchema: z.object({ project: z.string().describe('Nx project name or project:<name> id') }),
    },
    async ({ project }) => {
      try {
        return textResult(recipeR1(loadIndex(), project));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'graph_docs',
    {
      description:
        'Recipe R2: doc concepts and docPaths that document a project (and optionally its endpoints/channels).',
      inputSchema: z.object({
        project: z.string().describe('Nx project name or project:<name> id'),
        includeEndpoints: z.boolean().optional().describe('Include endpoint/channel-linked docs (default true)'),
      }),
    },
    async ({ project, includeEndpoints }) => {
      try {
        return textResult(recipeR2(loadIndex(), project, { includeEndpoints }));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'graph_endpoint',
    {
      description: 'Recipe R3: owners, implementers, callers, and docs for one HTTP endpoint or AsyncAPI channel.',
      inputSchema: z.object({
        id: z.string().optional().describe('Full node id, e.g. api:HTTP:POST:/auth/register'),
        method: z.string().optional().describe('HTTP method'),
        path: z.string().optional().describe('HTTP path starting with /'),
        operationId: z.string().optional(),
        channel: z.string().optional().describe('AsyncAPI channel name or api:channel:… id'),
      }),
    },
    async (args) => {
      try {
        return textResult(recipeR3(loadIndex(), args));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'graph_search',
    {
      description: 'Recipe R5: keyword search across graph node ids and attributes (typed hits, not raw repo files).',
      inputSchema: z.object({
        keyword: z.string(),
        limit: z.number().int().positive().max(200).optional(),
      }),
    },
    async ({ keyword, limit }) => {
      try {
        return textResult(recipeR5(loadIndex(), keyword, { limit }));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'graph_impact',
    {
      description:
        'Diff → blast radius: map changed paths (explicit and/or git) to owning projects and run R1 for each. Embedded R1 lists are samples; prefer *Count fields and samples.note.',
      inputSchema: z.object({
        paths: z.array(z.string()).optional().describe('Workspace-relative paths'),
        baseRef: z.string().optional().describe('Git base ref for baseRef...HEAD (e.g. main, origin/main)'),
        includeUncommitted: z
          .boolean()
          .optional()
          .describe('When baseRef is omitted, include unstaged/staged/untracked (default true)'),
      }),
    },
    async ({ paths, baseRef, includeUncommitted }) => {
      try {
        const workspaceRoot = resolveWorkspaceRoot(process.cwd());
        const index = loadIndex();
        const collected = collectImpactPaths({
          workspaceRoot,
          paths,
          baseRef,
          includeUncommitted,
        });
        return textResult(computeImpact(index, collected.paths, { baseRef: collected.baseRef }));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'graph_mentions',
    {
      description:
        'Soft references: textual mentions of a project outside depends_on (closes mentions-vs-declared-deps hole). Use after graph_r1 when copy-paste/string consumers matter.',
      inputSchema: z.object({
        project: z.string(),
        scope: z.enum(['workspace', 'neighbors']).optional().describe('Search scope (default workspace)'),
        maxFiles: z.number().int().positive().max(200).optional(),
      }),
    },
    async ({ project, scope, maxFiles }) => {
      try {
        const workspaceRoot = resolveWorkspaceRoot(process.cwd());
        return textResult(
          findMentions(loadIndex(), project, {
            workspaceRoot,
            scope,
            maxFiles,
          }),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}
