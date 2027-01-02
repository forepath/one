export type ToolEmbedTodoStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled' | 'unknown';

export interface ToolEmbedTodo {
  id: string;
  content: string;
  status: ToolEmbedTodoStatus;
}

export interface ToolEmbedSearchHit {
  path: string;
  line?: number;
  snippet: string;
}

export interface ToolEmbedWebSearchHit {
  title: string;
  url?: string;
  snippet?: string;
}

export type ToolEmbedDiffLineKind = 'add' | 'remove' | 'header' | 'context';

export interface ToolEmbedDiffLine {
  kind: ToolEmbedDiffLineKind;
  text: string;
}

export type ToolEmbedView =
  | {
      kind: 'todos';
      todos: ToolEmbedTodo[];
    }
  | {
      kind: 'bash';
      command: string;
      workdir?: string;
      output?: string;
      truncated: boolean;
      isError: boolean;
    }
  | {
      kind: 'read';
      filePath: string;
      offset?: number;
      limit?: number;
      content?: string;
      truncated: boolean;
    }
  | {
      kind: 'glob';
      pattern: string;
      path?: string;
      files: string[];
      truncated: boolean;
      total: number;
    }
  | {
      kind: 'grep';
      pattern: string;
      path?: string;
      include?: string;
      hits: ToolEmbedSearchHit[];
      truncated: boolean;
      total: number;
    }
  | {
      kind: 'edit';
      filePath: string;
      oldString?: string;
      newString?: string;
      content?: string;
      truncated: boolean;
    }
  | {
      kind: 'write';
      filePath: string;
      content?: string;
      truncated: boolean;
    }
  | {
      kind: 'patch';
      lines: ToolEmbedDiffLine[];
      truncated: boolean;
    }
  | {
      kind: 'webfetch';
      url: string;
      format?: string;
      body?: string;
      truncated: boolean;
      isError: boolean;
    }
  | {
      kind: 'websearch';
      query: string;
      hits: ToolEmbedWebSearchHit[];
      truncated: boolean;
      total: number;
      isError: boolean;
    }
  | {
      kind: 'task';
      description: string;
      prompt: string;
      subagentType: string;
      resultPreview?: string;
      truncated: boolean;
    }
  | {
      kind: 'skill';
      name: string;
      resultPreview?: string;
      truncated: boolean;
    }
  | {
      kind: 'invalid';
      tool: string;
      error: string;
    }
  | {
      /** `agenstra_handoff_create`: task handed over to another agent (links its handoff chat). */
      kind: 'handoff';
      title: string;
      message?: string;
      truncated: boolean;
      handoffId?: string;
      targetAgentId?: string;
      targetAgentName?: string;
      targetChatId?: string;
      isError: boolean;
      error?: string;
    }
  | {
      /** `agenstra_handoff_respond`: the answer to a received handoff. */
      kind: 'handoffResponse';
      status: 'completed' | 'failed';
      response: string;
      truncated: boolean;
      isError: boolean;
      error?: string;
    };
