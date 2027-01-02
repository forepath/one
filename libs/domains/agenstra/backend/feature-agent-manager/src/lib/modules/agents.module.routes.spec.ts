import { collectAccess, findRouteOverlaps } from '@forepath/shared/backend/util-access';

import { AgentsModule } from './agents.module';

describe('routes and live connections of AgentsModule', () => {
  let access: Awaited<ReturnType<typeof collectAccess>>;

  beforeAll(async () => {
    access = await collectAccess(AgentsModule);
  });

  it('are registered in this order', () => {
    expect(access.routes.map(({ route }) => route)).toMatchInlineSnapshot(`
      [
        "GET /instance-status",
        "POST /agents/:id/permissions/:permissionId/reply",
        "POST /agents/:id/questions/:questionId/reply",
        "GET /agents/:id/messages/latest-agent",
        "GET /agents/:agentId/chats",
        "GET /agents/:agentId/chats/count",
        "POST /agents/:agentId/chats",
        "GET /agents/:agentId/chats/:chatId",
        "PUT /agents/:agentId/chats/:chatId",
        "DELETE /agents/:agentId/chats/:chatId",
        "GET /agents/:agentId/chats/:chatId/messages",
        "POST /agents/:agentId/vnc/sessions",
        "GET /agents",
        "GET /agents/progress",
        "GET /agents/:id/models",
        "GET /agents/:id",
        "POST /agents/:id/start",
        "POST /agents/:id/stop",
        "POST /agents/:id/restart",
        "POST /agents",
        "POST /agents/:id",
        "DELETE /agents/:id",
        "GET /config",
        "GET /agents/:agentId/graph",
        "GET /agents/:agentId/graph/status",
        "GET /agents/:agentId/graph/overview",
        "GET /agents/:agentId/graph/digest",
        "GET /agents/:agentId/graph/search",
        "GET /agents/:agentId/graph/nodes",
        "GET /agents/:agentId/graph/neighbors",
        "GET /agents/:agentId/graph/path",
        "GET /agents/:agentId/graph/file",
        "GET /agents/:agentId/graph/references",
        "POST /agents/:agentId/graph/refresh",
        "POST /graphs/compose",
        "GET /agent-context/graphs/environments",
        "GET /agent-context/graphs/overview",
        "GET /agent-context/graphs/document",
        "GET /agent-context/graphs/search",
        "GET /agent-context/graphs/nodes",
        "GET /agent-context/graphs/neighbors",
        "GET /agent-context/graphs/path",
        "GET /agent-context/graphs/file",
        "GET /agent-context/graphs/references",
        "POST /agent-context/graphs/refresh",
        "HEAD /agents/:agentId/files/*path",
        "GET /agents/:agentId/files/*path",
        "PUT /agents/:agentId/files/*path",
        "GET /agents/:agentId/files",
        "POST /agents/:agentId/files/*path",
        "DELETE /agents/:agentId/files/*path",
        "PATCH /agents/:agentId/files/*path",
        "GET /agents/:agentId/system-files",
        "PUT /agents/:agentId/system-files/*path",
        "POST /agents/:agentId/system-files/*path",
        "DELETE /agents/:agentId/system-files/*path",
        "POST /agents/:agentId/workspace-index/rebuild-signal",
        "GET /agents/:agentId/vcs/status",
        "GET /agents/:agentId/vcs/branches",
        "GET /agents/:agentId/vcs/diff",
        "POST /agents/:agentId/vcs/stage",
        "POST /agents/:agentId/vcs/unstage",
        "POST /agents/:agentId/vcs/commit",
        "POST /agents/:agentId/vcs/push",
        "POST /agents/:agentId/vcs/pull",
        "POST /agents/:agentId/vcs/fetch",
        "POST /agents/:agentId/vcs/workspace/prepare-clean",
        "POST /agents/:agentId/vcs/rebase",
        "POST /agents/:agentId/vcs/branches/:branch/switch",
        "POST /agents/:agentId/vcs/branches",
        "DELETE /agents/:agentId/vcs/branches/:branch",
        "POST /agents/:agentId/vcs/conflicts/resolve",
        "POST /agents/:agentId/automation/verify-commands",
        "GET /isolation",
        "POST /isolation/probe",
        "GET /egress/events",
        "GET /agents/:id/egress",
        "GET /agents/:agentId/environment",
        "GET /agents/:agentId/environment/count",
        "POST /agents/:agentId/environment",
        "PUT /agents/:agentId/environment/:id",
        "DELETE /agents/:agentId/environment/:id",
        "DELETE /agents/:agentId/environment",
        "GET /configuration-overrides",
        "PUT /configuration-overrides/:settingKey",
        "DELETE /configuration-overrides/:settingKey",
        "GET /agent-context/health",
        "GET /agent-context/tickets/:ticket",
        "GET /agent-context/tickets/:ticket/mounts",
        "GET /agent-context/tickets/:ticket/search",
        "GET /agent-context/tickets/:ticket/items/:ref",
        "POST /agent-context/tickets/:ticket/access-requests",
        "GET /agent-context/tickets/:ticket/access-requests/:requestId",
        "POST /agent-context/tickets/:ticket/changes",
        "GET /agent-context/tickets/:ticket/changes/:requestId",
        "GET /agent-context/tasks",
        "GET /agent-context/tasks/:taskId",
        "POST /agent-context/tasks",
        "PATCH /agent-context/tasks/:taskId",
        "DELETE /agent-context/tasks/:taskId",
        "POST /agent-context/tasks/:taskId/runs",
        "GET /agent-context/handoffs/agents",
        "GET /agent-context/handoffs/agents/:agentId/profile",
        "PUT /agent-context/handoffs/profile",
        "POST /agent-context/handoffs",
        "GET /agent-context/handoffs/:handoffId",
        "POST /agent-context/handoffs/:handoffId/response",
        "GET /agent-context/deployments/workflows",
        "GET /agent-context/deployments/workflows/:workflowId",
        "POST /agent-context/deployments/workflows/:workflowId/sync",
        "POST /agent-context/deployments/workflows",
        "PATCH /agent-context/deployments/workflows/:workflowId",
        "DELETE /agent-context/deployments/workflows/:workflowId",
        "GET /agent-context/deployments/connections",
        "POST /agent-context/deployments/workflows/:workflowId/trigger",
        "GET /agent-context/deployments/runs",
        "GET /agent-context/deployments/runs/:runId",
        "GET /agent-context/deployments/runs/:runId/logs",
        "POST /agent-context/deployments/runs/:runId/cancel",
        "GET /agent-context/deployments/actions/:requestId",
        "POST /agent-context/client-tools/:ticket/calls",
        "POST /agent-context/client-tools/:ticket/calls/:callId/wait",
      ]
    `);
  });

  it('do not exist twice', () => {
    expect(new Set(access.routes.map(({ route }) => route)).size).toBe(access.routes.length);
  });

  // A route that comes too early answers instead of the one that is meant.
  it('win in the same order where several routes answer the same address', () => {
    expect(findRouteOverlaps(access.routes)).toMatchInlineSnapshot(`
      [
        "GET /agent-context/handoffs/agents before GET /agent-context/handoffs/:handoffId",
        "GET /agents/:agentId/chats/count before GET /agents/:agentId/chats/:chatId",
        "GET /agents/progress before GET /agents/:id",
        "HEAD /agents/:agentId/files/*path before GET /agents/:agentId/files/*path",
      ]
    `);
  });

  // The later ones use the server of the first one.
  it('start in the same order', () => {
    expect(access.gateways.map(({ name }) => name)).toMatchInlineSnapshot(`
      [
        "AgentsGateway",
      ]
    `);
  });
});
