import { type AgenstraUi, type ToolCallUi, toolCallUi } from '@forepath/agenstra/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

let toolCallUis: readonly ToolCallUi[] = [];

/** The texts of the chat are built outside of components, so the tools of the assistants are known to the whole console. */
export function registerToolCallUis(uis: readonly AgenstraUi[]): void {
  toolCallUis = uis.flatMap((ui) => listContributions(ui, toolCallUi));
}

/** What the installed assistants say about their tools. */
export function getToolCallUis(): readonly ToolCallUi[] {
  return toolCallUis;
}

const isListed = (list: 'todoTools' | 'hiddenTools' | 'subagentTools', name: string): boolean =>
  toolCallUis.some((ui) => ui[list].includes(name));

export const isTodoTool = (name: string): boolean => isListed('todoTools', name);

/** Whether the chat leaves out calls of this tool, because it already shows what they do. */
export const isHiddenTool = (name: string): boolean => isListed('hiddenTools', name.trim().toLowerCase());

export const isSubagentTool = (name: string): boolean => isListed('subagentTools', name);
