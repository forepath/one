import { fpcNextStep, type FpcStep, fpcStepReachable } from './steps.utils';

const steps = (...flags: Partial<FpcStep>[]): FpcStep[] =>
  flags.map((flag, index) => ({ id: `${index}`, label: `Step ${index}`, ...flag }));

describe('fpcStepReachable', () => {
  it('always goes back', () => {
    expect(fpcStepReachable(steps({ invalid: true }, {}, {}), 2, 0, true)).toBe(true);
  });

  it('goes forward over complete steps only when it is linear', () => {
    const list = steps({}, { invalid: true }, {});

    expect(fpcStepReachable(list, 0, 1, true)).toBe(true);
    expect(fpcStepReachable(list, 0, 2, true)).toBe(false);
    expect(fpcStepReachable(list, 0, 2, false)).toBe(true);
  });

  it('skips disabled steps and refuses them as a target', () => {
    const list = steps({}, { disabled: true, invalid: true }, {});

    expect(fpcStepReachable(list, 0, 2, true)).toBe(true);
    expect(fpcStepReachable(list, 0, 1, false)).toBe(false);
  });

  it('refuses steps that do not exist', () => {
    expect(fpcStepReachable(steps({}), 0, 1, false)).toBe(false);
    expect(fpcStepReachable(steps({}), 0, -1, false)).toBe(false);
  });
});

describe('fpcNextStep', () => {
  it('finds the next step that is not disabled, in both directions', () => {
    const list = steps({}, { disabled: true }, {});

    expect(fpcNextStep(list, 0, 1)).toBe(2);
    expect(fpcNextStep(list, 2, -1)).toBe(0);
    expect(fpcNextStep(list, 2, 1)).toBeNull();
  });
});
