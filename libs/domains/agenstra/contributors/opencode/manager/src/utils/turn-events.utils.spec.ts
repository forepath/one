import { automationTurnStatusOf, interactionOf, parseModelOption, permissionTypeOf } from './turn-events.utils';

describe('events of a turn', () => {
  it('tells permissions and questions apart', () => {
    const asked = { type: 'question', questionId: 'q', session_id: 's' };

    expect(interactionOf({ ...asked, subtype: 'permission.v2' })).toEqual({
      requestId: 'q',
      sessionId: 's',
      kind: 'permission',
    });
    expect(interactionOf({ ...asked, subtype: 'question' })?.kind).toBe('question');
    expect(interactionOf({ type: 'question', questionId: 'q' })).toBeNull();
    expect(interactionOf({ type: 'delta', delta: 'a' })).toBeNull();
  });

  it('reads the type of a permission', () => {
    expect(permissionTypeOf({ type: 'question', result: { permissionType: 'bash' } })).toBe('bash');
    expect(permissionTypeOf({ type: 'question', result: 'text' })).toBeUndefined();
  });

  it('keeps the last status that an automation has reported', () => {
    expect(automationTurnStatusOf({ type: 'delta', delta: 'x' }, 'continue')).toBe('continue');
    expect(automationTurnStatusOf({ type: 'x', automationTurnStatus: 'complete' }, 'continue')).toBe('complete');
    expect(
      automationTurnStatusOf(
        { type: 'tool_result', name: 'StructuredOutput', args: { status: 'complete' } },
        undefined,
      ),
    ).toBe('complete');
  });

  it('splits models at the first slash', () => {
    expect(parseModelOption('openrouter/meta/llama')).toEqual({ providerID: 'openrouter', modelID: 'meta/llama' });
    expect(parseModelOption('big-pickle')).toEqual({ providerID: 'opencode', modelID: 'big-pickle' });
  });
});
