import type { ToolCallUi } from '@forepath/agenstra/frontend/util-contributor-host';

import { buildToolEmbed } from '../utils/tool-embeds.utils';

import { toolCallDisplays } from './tool-calls.labels';

/** How the chat shows the tools of OpenCode. */
export const OPENCODE_TOOL_CALLS: ToolCallUi = {
  displays: toolCallDisplays,
  buildEmbed: buildToolEmbed,
  todoTools: ['todowrite', 'todoread', 'todo_write', 'todo_read', 'todos'],
  // The chat shows the question itself, with its answers.
  hiddenTools: ['question'],
  subagentTools: ['subagent', 'task'],
};
