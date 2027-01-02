import {
  asString,
  type AgenstraUi,
  type AssistantConfigurationUi,
  assistantConfigurationUi,
  defineAgenstraContributorUi,
  type ToolCallUi,
  toolCallUi,
  toResultText,
} from '@forepath/agenstra/frontend/util-contributor-host';

/** An assistant with a tool for commands and one for to-dos, a hidden tool and one that starts subagents. */
export const SAMPLE_TOOLS: ToolCallUi = {
  displays: () => ({
    run: { label: 'Run command', icon: 'terminal' },
    read: { label: 'Read', icon: 'file-earmark-text' },
  }),
  buildEmbed: ({ name, args, result, isError }) => {
    const command = asString(args['command']);

    return name === 'run' && command
      ? { kind: 'bash', command, output: toResultText(result), truncated: false, isError }
      : undefined;
  },
  todoTools: ['plan'],
  hiddenTools: ['ask', 'question'],
  subagentTools: ['delegate'],
};

export function createSampleAssistant(configuration: Partial<AssistantConfigurationUi> = {}): AgenstraUi {
  return defineAgenstraContributorUi({
    key: 'sample',
    displayName: () => 'Sample',
    labels: {
      settings: { sampleLimit: { title: 'Limit' } },
      settingCategories: { sample: { label: 'Sample settings' } },
    },
    notices: () => ({ events: { 'sample.changed': { title: () => 'Changed' } } }) as never,
    routes: [
      {
        id: 'sample-config',
        formerIds: ['old-config'],
        area: 'admin',
        label: () => 'Configuration',
        navigation: { group: 'agents', icon: 'robot', label: () => 'Agents' },
        load: async () => [{ path: '', children: [] }],
      },
      { id: 'sample-help', area: 'customer', title: () => 'Help', load: async () => [] },
    ],
    contributes: [
      toolCallUi(SAMPLE_TOOLS),
      assistantConfigurationUi({
        pageId: 'sample-config',
        appliedEvent: 'sampleApplied',
        loadDialog: async () => {
          throw new Error('No dialog');
        },
        ...configuration,
      }),
    ],
  });
}
