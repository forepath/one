import { extensionPoint } from './extension-point';

interface Greeter {
  greet(): string;
}

describe('extensionPoint', () => {
  const greeters = extensionPoint<Greeter>('greeting', 'greeters');

  it('declares contributions with the name of its owner', () => {
    const greeter = { greet: (): string => 'Hello' };

    expect(greeters.id).toBe('extension:greeting:greeters');
    expect(greeters(greeter)).toEqual({ type: 'extension:greeting:greeters', value: greeter });
  });

  it('takes classes', () => {
    class Polite implements Greeter {
      greet(): string {
        return 'Good day';
      }
    }

    expect(greeters(Polite).value).toBe(Polite);
  });

  it('refuses names that are no keys', () => {
    expect(() => extensionPoint('Greeting', 'greeters')).toThrow('not a valid key');
    expect(() => extensionPoint('greeting', 'My Greeters')).toThrow('not a valid key');
  });
});
