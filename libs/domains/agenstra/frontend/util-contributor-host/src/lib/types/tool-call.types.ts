import type { ToolEmbedView } from './tool-embed.types';

/** Name and icon of a tool in the chat. */
export interface ToolCallDisplay {
  label: string;
  /** Bootstrap icon without `bi-`. */
  icon: string;
}

/** A tool call with its answer, as far as both are known. */
export interface ToolCall {
  /** In small letters and with underscores. */
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  isError: boolean;
  title: string | undefined;
  message: string | undefined;
}

/** How the chat shows the tools of an assistant. Names are in small letters and with underscores. */
export interface ToolCallUi {
  /** Names and icons of the tools. The chat shows other tools with their own name. */
  readonly displays: () => Readonly<Record<string, ToolCallDisplay>>;
  /** What the chat shows instead of the plain text of a call. Nothing for calls that it cannot read. */
  readonly buildEmbed: (call: ToolCall) => ToolEmbedView | undefined;
  /** Tools that read or write the to-dos of a chat. */
  readonly todoTools: readonly string[];
  /** Tools whose calls the chat leaves out, because it already shows what they do. */
  readonly hiddenTools: readonly string[];
  /** Tools that let another agent work. */
  readonly subagentTools: readonly string[];
}
