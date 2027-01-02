import { createSampleAssistant, SAMPLE_TOOLS } from './testing/sample-assistant.testing';
import { getToolCallUis, isHiddenTool, isSubagentTool, isTodoTool, registerToolCallUis } from './tool-calls.registry';

describe('tool calls of the assistants', () => {
  afterEach(() => registerToolCallUis([]));

  it('are known after the start of the console', () => {
    expect(getToolCallUis()).toEqual([]);
    expect(isTodoTool('plan')).toBe(false);

    registerToolCallUis([createSampleAssistant()]);

    expect(getToolCallUis()).toEqual([SAMPLE_TOOLS]);
    expect([isTodoTool('plan'), isHiddenTool(' Ask '), isSubagentTool('delegate')]).toEqual([true, true, true]);
    expect([isTodoTool('run'), isHiddenTool('run'), isSubagentTool('run')]).toEqual([false, false, false]);
  });
});
