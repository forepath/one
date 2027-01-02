import { enabledBySetting } from './enabled-by-setting';

describe('enabledBySetting', () => {
  afterEach(() => {
    delete process.env.SWITCH;
  });

  it.each([
    [undefined, true, true],
    ['', false, false],
    ['maybe', true, true],
    ['TRUE', false, true],
    ['1', false, true],
    [' false ', true, false],
    ['0', true, false],
  ])('reads %p with default %p as %p', (raw, fallback, expected) => {
    if (raw !== undefined) process.env.SWITCH = raw;

    expect(enabledBySetting('SWITCH', fallback)()).toBe(expected);
  });
});
