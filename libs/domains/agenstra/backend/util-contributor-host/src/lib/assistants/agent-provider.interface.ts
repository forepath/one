import type { AgentInteractions } from './agent-interactions.interface';
import type { AgentServer } from './agent-server.interface';
import type { AgentTerminals } from './agent-terminals.interface';
import type { AgentTransport } from './constants/agent-transport.constants';

export interface AgentResponseObject {
  type: string;
  subtype?: string;
  is_error?: boolean;
  duration_ms?: number;
  duration_api_ms?: number;
  /** Assistant text (string) or structured payload (e.g. tool_result). */
  result?: unknown;
  session_id?: string;
  request_id?: string;
  [key: string]: unknown; // Allow additional properties
}

export interface AgentProviderCapabilities {
  /**
   * Wire transport used for agent messaging.
   */
  transport?: AgentTransport;

  /**
   * Provider supports the chat flow (`chat` websocket event).
   */
  supportsChat: boolean;

  /**
   * Provider can produce incremental output (streaming) for a single chat request.
   */
  supportsStreaming: boolean;

  /**
   * Provider can surface tool call lifecycle events (start/progress/result).
   */
  supportsToolEvents: boolean;

  /**
   * Provider can surface explicit questions back to the user (choice prompts).
   */
  supportsQuestions: boolean;
}

/**
 * Agent provider models interface.
 */
export interface AgentProviderModels {
  /**
   * The models object
   * @param key - The model identifier
   * @param value - The model name
   */
  [key: string]: string;
}

/**
 * An assistant that works in the containers of the environments. Contributors add one with `aiAssistant`.
 *
 * The optional groups at the end say what else an assistant can do. The agent manager only offers what is there.
 */
export interface AgentProvider {
  /**
   * Get the unique type identifier for this provider.
   * This is used to identify which provider to use for a given agent.
   * @returns The agent type string (e.g., 'acme')
   */
  getType(): string;

  /**
   * Get the human-readable display name for this provider.
   * This is used in UI components to show a friendly name to users.
   * @returns The display name string (e.g., 'Acme')
   */
  getDisplayName(): string;

  /**
   * Get capabilities supported by this provider. Used for feature gating in backend and UI.
   */
  getCapabilities(): AgentProviderCapabilities;

  /**
   * Get the Docker image (including tag) to use for containers created for this provider.
   * @returns The Docker image string (e.g., 'ghcr.io/forepath/agenstra-manager-worker:latest')
   */
  getDockerImage(): string;

  /**
   * Get the base path for the provider.
   * This is used to construct file system paths within agent containers.
   * @returns The base path string (e.g., '/app'). Defaults to '/app' if not implemented.
   */
  getBasePath?(): string;

  /**
   * Get the base path for the provider's configuration.
   * This is used to construct the API base URL for the provider's configuration.
   * @returns The base path string (e.g., '~/.config/acme')
   */
  getConfigBasePath?(): string;

  /**
   * Get the path to the repository relative to the base path for the provider.
   * This is used to construct the repository path within agent containers.
   * @returns The repository path string (e.g., 'repository'). Defaults to '' if not implemented.
   */
  getRepositoryPath?(): string;

  /**
   * Get the environment variables for the provider.
   * This is used to set environment variables within agent containers.
   * @returns The environment variables object. Defaults to {} if not implemented.
   */
  getEnvironmentVariables?(): Record<string, string>;

  /**
   * Get the command to list models.
   * @returns The command to list models
   */
  getModelsListCommand(): string | undefined;

  /**
   * Send a message to the agent and get a response.
   * @param agentId - The UUID of the agent
   * @param containerId - The Docker container ID where the agent is running
   * @param message - The message to send to the agent
   * @param options - Optional configuration (e.g., model name)
   * @returns The agent's response as a string
   */
  sendMessage(agentId: string, containerId: string, message: string, options?: AgentProviderOptions): Promise<string>;

  /**
   * Optional streaming variant of sendMessage.
   * When implemented, yields incremental response chunks (typically stdout lines) as they become available.
   *
   * The gateway is responsible for turning these chunks into structured chat events and a final transcript message.
   */
  sendMessageStream?(
    agentId: string,
    containerId: string,
    message: string,
    options?: AgentProviderOptions,
  ): AsyncIterable<string>;

  /**
   * Send an initialization message to the agent.
   * This is typically sent once when the agent first starts to establish context.
   * @param agentId - The UUID of the agent
   * @param containerId - The Docker container ID where the agent is running
   * @param options - Optional configuration (e.g., model name)
   * @returns Promise that resolves when initialization is complete
   */
  sendInitialization(agentId: string, containerId: string, options?: AgentProviderOptions): Promise<void>;

  /**
   * Convert the response from the agent to a parseable string.
   * Responses can have several lines, each with a separate JSON object.
   * @param response - The response from the agent
   * @returns The parseable strings
   */
  toParseableStrings(response: string): string[];

  /**
   * Parse the result of the models list command.
   * @param result - The result of the models list command
   * @returns The list of models
   */
  toModelsList(result: string): AgentProviderModels | undefined;

  /**
   * Convert the response from the agent to a unified response object.
   * @param response - The response from the agent
   * @returns The unified response object
   */
  toUnifiedResponse(response: string): AgentResponseObject | undefined;

  /**
   * Optional structured streaming variant for providers that report events while they work.
   */
  streamChatEvents?(
    agentId: string,
    containerId: string,
    message: string,
    options?: AgentProviderOptions,
  ): AsyncIterable<AgentResponseObject>;

  /**
   * Models that the running assistant offers, by `provider/model`. Without it, or when it fails, the command of
   * {@link getModelsListCommand} is used.
   */
  listModels?(agentId: string, containerId: string): Promise<AgentProviderModels>;

  /** The assistant runs as a server in the container. */
  readonly server?: AgentServer;

  /** The assistant asks for permissions or has questions while it works. */
  readonly interactions?: AgentInteractions;

  /** The assistant opens terminals in the container. */
  readonly terminals?: AgentTerminals;
}

/**
 * Options for agent provider operations.
 */
export interface AgentProviderOptions {
  /**
   * Optional model identifier (e.g., 'gpt-4', 'claude-3', etc.)
   */
  model?: string;

  /**
   * Optional flag to continue the agent's session.
   * @default false
   */
  continue?: boolean;

  /**
   * Appended to the session key for isolated one-off runs (e.g. prompt enhancement).
   * Ignored by providers that do not use resume-based sessions.
   */
  resumeSessionSuffix?: string;
}
