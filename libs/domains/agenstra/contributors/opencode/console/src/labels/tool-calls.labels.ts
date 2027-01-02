import type { ToolCallDisplay } from '@forepath/agenstra/frontend/util-contributor-host';

/** Names and icons of the tools of OpenCode, also under the names that older versions used. */
export const toolCallDisplays = (): Record<string, ToolCallDisplay> => {
  const bash: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayBash:Bash`,
    icon: 'terminal',
  };
  const edit: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayEdit:Edit`,
    icon: 'pencil-square',
  };
  const patch: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayPatch:Apply patch`,
    icon: 'file-diff',
  };
  const grep: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayGrep:Grep`,
    icon: 'search',
  };
  const todos: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayTodos:Todos`,
    icon: 'list-check',
  };
  const webfetch: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayWebfetch:Web fetch`,
    icon: 'globe2',
  };
  const websearch: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayWebsearch:Web search`,
    icon: 'search',
  };
  const task: ToolCallDisplay = {
    label: $localize`:@@opencode-toolDisplayTask:Subagent`,
    icon: 'diagram-3',
  };

  return {
    bash,
    shell: bash,
    execute: bash,
    read: {
      label: $localize`:@@opencode-toolDisplayRead:Read`,
      icon: 'file-earmark-text',
    },
    write: {
      label: $localize`:@@opencode-toolDisplayWrite:Write`,
      icon: 'file-earmark-plus',
    },
    edit,
    str_replace: edit,
    strreplace: edit,
    apply_patch: patch,
    applypatch: patch,
    patch,
    glob: {
      label: $localize`:@@opencode-toolDisplayGlob:Glob`,
      icon: 'folder2-open',
    },
    grep,
    search: grep,
    todowrite: todos,
    todoread: todos,
    todo_write: todos,
    todo_read: todos,
    todos,
    webfetch,
    web_fetch: webfetch,
    websearch,
    web_search: websearch,
    task,
    subagent: task,
    skill: {
      label: $localize`:@@opencode-toolDisplaySkill:Skill`,
      icon: 'stars',
    },
    invalid: {
      label: $localize`:@@opencode-toolDisplayInvalid:Invalid`,
      icon: 'exclamation-octagon',
    },
  };
};
