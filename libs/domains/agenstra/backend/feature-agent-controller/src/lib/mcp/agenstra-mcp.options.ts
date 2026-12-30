import {
  createSpecFileLoader,
  type JsonSchema,
  type McpModuleOptions,
  type McpSocketJoin,
} from '@forepath/identity/backend/feature-mcp';

import {
  AGENSTRA_WEBSOCKETS,
  CLIENTS_SOCKET_FORWARD_SCOPES,
  CLIENTS_SOCKET_INBOUND_SCOPES,
  CLIENTS_SOCKET_OUTBOUND_SCOPES,
  PAGES_SOCKET_INBOUND_SCOPES,
  PAGES_SOCKET_OUTBOUND_SCOPES,
  STATUS_SOCKET_INBOUND_SCOPES,
  STATUS_SOCKET_OUTBOUND_SCOPES,
  TICKETS_SOCKET_INBOUND_SCOPES,
  TICKETS_SOCKET_OUTBOUND_SCOPES,
} from '../auth/agenstra-websocket.scopes';
import { CLIENT_CHAT_PLAN_EVENTS } from '../services/client-chat-plan.constants';

const SPEC_DIRECTORY = 'libs/domains/agenstra/backend/feature-agent-controller/spec';
const SELECT_WORKSPACE: McpSocketJoin = {
  event: 'setClient',
  parameters: { clientId: 'Id of the workspace (client).' },
  confirmedBy: 'setClientSuccess',
};
const OPEN_ENVIRONMENT: McpSocketJoin = {
  event: 'login',
  forwarded: true,
  parameters: { agentId: 'Id of the environment (agent).' },
  confirmedBy: 'forwardAck',
};
/** Events of one environment; the gateway relays them after the environment was opened. */
const ENVIRONMENT_EVENTS = [
  'containerStats',
  'opencodeConfigSynced',
  'environmentProgress',
  'egressStatusChanged',
  'chatMessage',
  'chatMessageBatch',
  'chatEvent',
  'messageFilterResult',
  'fileUpdateNotification',
  'workspaceIndexChanged',
  'workspaceIndexRebuildRequired',
  'gitStateChanged',
];
const AGENT_ID = { type: 'string', format: 'uuid', description: 'Id of the environment (agent).' };

function payload(properties: Record<string, unknown>, required: string[]): JsonSchema {
  return { type: 'object', properties, required };
}

/** Agenstra's part of the MCP server: its sockets, and the actions that only exist there. */
export const AGENSTRA_MCP_OPTIONS: McpModuleOptions = {
  serverName: 'agenstra',
  productName: 'Agenstra',
  productDescription:
    'Agenstra runs AI agents in isolated environments. In the API a workspace is called "client" and an environment is called "agent".',
  workflows: [
    'Get an overview: list the clients (workspaces), then the agents (environments) of a client. Most operations need both ids.',
    'Give an agent work: send a chat message to the environment. The answer comes back when the turn is finished and can take minutes.',
    'Plan before changing code: createChatPlan starts a plan, read it again until it is ready, change it with refineChatPlan and run it with executeChatPlan.',
    'Work with tickets: list or create tickets of a workspace, add comments, and start the automation of a ticket to let an agent work on it.',
    'Read or change files: list the files of an environment, read one, write it back, then use the version control operations to commit.',
  ],
  tenantPath: false,
  loadOpenApi: createSpecFileLoader(__dirname, SPEC_DIRECTORY, 'openapi.yaml'),
  loadAsyncApi: createSpecFileLoader(__dirname, SPEC_DIRECTORY, 'asyncapi.yaml'),
  sockets: [
    {
      name: AGENSTRA_WEBSOCKETS.clients,
      namespace: () => process.env.WEBSOCKET_NAMESPACE || 'socket/clients',
      inbound: CLIENTS_SOCKET_INBOUND_SCOPES,
      forward: CLIENTS_SOCKET_FORWARD_SCOPES,
      outbound: CLIENTS_SOCKET_OUTBOUND_SCOPES,
      defaultJoins: [SELECT_WORKSPACE],
      joins: Object.fromEntries(ENVIRONMENT_EVENTS.map((event) => [event, [SELECT_WORKSPACE, OPEN_ENVIRONMENT]])),
      internalEvents: [
        'error',
        'forwardAck',
        'setClientSuccess',
        'remoteDisconnected',
        'remoteReconnecting',
        'remoteReconnected',
        'remoteReconnectError',
        'remoteReconnectFailed',
        'loginSuccess',
        'loginError',
        'logoutSuccess',
        // History (REST) and answers of the actions below.
        'restoreChatSuccess',
        'chatEnhanceResult',
        'ticketBodyResult',
      ],
      // Not listed because REST covers them: chat, restoreChat, cancelChatPlan. Not listed because they only make sense
      // for an open editor: fileUpdate, login, logout.
      actions: [
        {
          event: CLIENT_CHAT_PLAN_EVENTS.createChatPlan,
          access: 'write',
          summary: 'Start a chat plan: the agent explores and proposes a plan without changing anything',
          joins: [SELECT_WORKSPACE],
          repliedBy: 'forwardAck',
        },
        {
          event: CLIENT_CHAT_PLAN_EVENTS.refineChatPlan,
          access: 'write',
          summary: 'Change a chat plan with another message',
          joins: [SELECT_WORKSPACE],
          repliedBy: 'forwardAck',
        },
        {
          event: CLIENT_CHAT_PLAN_EVENTS.executeChatPlan,
          access: 'write',
          summary: 'Execute a chat plan that is ready',
          joins: [SELECT_WORKSPACE],
          repliedBy: 'forwardAck',
        },
        {
          event: CLIENT_CHAT_PLAN_EVENTS.retryChatPlan,
          access: 'write',
          summary: 'Retry a failed chat plan',
          joins: [SELECT_WORKSPACE],
          repliedBy: 'forwardAck',
        },
        {
          event: 'enhanceChat',
          id: 'enhanceChatMessage',
          access: 'write',
          summary: 'Improve the wording of a chat message before sending it',
          joins: [SELECT_WORKSPACE],
          forwarded: true,
          repliedBy: 'chatEnhanceResult',
          payloadSchema: payload(
            { agentId: AGENT_ID, message: { type: 'string', description: 'Message to improve.' } },
            ['agentId', 'message'],
          ),
        },
        {
          event: 'generateTicketBody',
          access: 'write',
          summary: 'Write a ticket description from its title',
          joins: [SELECT_WORKSPACE],
          forwarded: true,
          repliedBy: 'ticketBodyResult',
          payloadSchema: payload(
            { agentId: AGENT_ID, title: { type: 'string', description: 'Title of the ticket.' } },
            ['agentId', 'title'],
          ),
        },
      ],
    },
    {
      name: AGENSTRA_WEBSOCKETS.status,
      namespace: () => process.env.STATUS_WEBSOCKET_NAMESPACE || 'socket/status',
      inbound: STATUS_SOCKET_INBOUND_SCOPES,
      outbound: STATUS_SOCKET_OUTBOUND_SCOPES,
      defaultJoins: [],
      internalEvents: ['error'],
      // setActiveEnvironment describes what a browser window currently shows and is left out.
      actions: [
        { event: 'markEnvironmentRead', access: 'write', summary: 'Mark the messages of an environment as read' },
        { event: 'markChatSessionRead', access: 'write', summary: 'Mark the messages of a chat session as read' },
      ],
    },
    {
      name: AGENSTRA_WEBSOCKETS.tickets,
      namespace: () => process.env.TICKETS_WEBSOCKET_NAMESPACE || 'socket/tickets',
      inbound: TICKETS_SOCKET_INBOUND_SCOPES,
      outbound: TICKETS_SOCKET_OUTBOUND_SCOPES,
      defaultJoins: [SELECT_WORKSPACE],
      internalEvents: ['error', 'setClientSuccess'],
      actions: [],
    },
    {
      name: AGENSTRA_WEBSOCKETS.pages,
      namespace: () => process.env.KNOWLEDGE_WEBSOCKET_NAMESPACE || 'socket/pages',
      inbound: PAGES_SOCKET_INBOUND_SCOPES,
      outbound: PAGES_SOCKET_OUTBOUND_SCOPES,
      defaultJoins: [SELECT_WORKSPACE],
      internalEvents: ['error', 'setClientSuccess'],
      actions: [],
    },
  ],
};
