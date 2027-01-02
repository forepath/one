import type { SlashCommand } from '@forepath/agenstra/frontend/util-contributor-host';

/** Commands that OpenCode always has, see `packages/opencode/src/command/index.ts` of OpenCode. */
export const BUILTIN_SLASH_COMMANDS: readonly SlashCommand[] = [
  { name: '/init', description: 'guided AGENTS.md setup' },
  { name: '/review', description: 'review changes [commit|branch|pr], defaults to uncommitted' },
];
