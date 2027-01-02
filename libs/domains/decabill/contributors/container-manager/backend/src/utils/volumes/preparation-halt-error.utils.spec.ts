import { PreparationHaltError } from './preparation-halt-error.utils';

describe('PreparationHaltError', () => {
  it('carries what the stack waits for', () => {
    const result = { wait: 'question' } as never;

    expect(new PreparationHaltError(result).result).toBe(result);
    expect(new PreparationHaltError(null)).toMatchObject({ result: null, message: 'Stack is not deployed' });
  });
});
