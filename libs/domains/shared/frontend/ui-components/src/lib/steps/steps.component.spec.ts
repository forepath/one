import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcStepsComponent } from './steps.component';
import { fpcNextStep, type FpcStep, fpcStepReachable } from './steps.utils';

const STEPS: FpcStep[] = [
  { id: 'general', label: 'General' },
  { id: 'source', label: 'Source', invalid: true },
  { id: 'hardware', label: 'Hardware', optional: true },
];

describe('FpcStepsComponent', () => {
  let fixture: ComponentFixture<FpcStepsComponent>;
  const host = (): HTMLElement => fixture.nativeElement;
  const classes = (): string[] =>
    Array.from(host().querySelectorAll('li')).map((item) => item.className.replace(/fpc-steps__item-*/g, '').trim());
  const set = (inputs: Record<string, unknown>): void => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(FpcStepsComponent);
    set({ steps: STEPS, active: 2, ariaLabel: 'Order' });
  });

  it('shows done, faulty and current steps', () => {
    expect(classes()).toEqual(['done', 'faulty', 'active']);
    expect(host().querySelector('[aria-current="step"]')?.textContent).toContain('Hardware');
    expect(host().querySelector('button')).toBeNull();
  });

  it('marks everything as done at the end', () => {
    set({ steps: [STEPS[0], STEPS[2]], active: 1, completed: true });

    expect(classes()).toEqual(['done', 'done']);
    expect(host().querySelector('[aria-current]')).toBeNull();
  });

  it('keeps the numbers in the prominent look', () => {
    set({ prominent: true });
    expect(host().querySelector('li')?.textContent).toContain('1');
  });

  it('leads to steps that can be reached', () => {
    const chosen: number[] = [];

    fixture.componentInstance.chosen.subscribe((index) => chosen.push(index));
    set({ selectable: true, active: 1, optionalLabel: 'optional' });
    host()
      .querySelectorAll('button')
      .forEach((button) => button.click());
    expect(chosen).toEqual([0, 1]);
    expect(host().textContent).toContain('(optional)');

    set({ disabled: true });
    expect(Array.from(host().querySelectorAll('button')).every((button) => button.disabled)).toBe(true);
  });
});

describe('step order', () => {
  it('goes forward past valid steps only, unless the order is free', () => {
    expect(fpcStepReachable(STEPS, 0, 1, true)).toBe(true);
    expect(fpcStepReachable(STEPS, 0, 2, true)).toBe(false);
    expect(fpcStepReachable(STEPS, 0, 2, false)).toBe(true);
    expect(fpcStepReachable(STEPS, 2, 0, true)).toBe(true);
    expect(fpcStepReachable(STEPS, 0, 9, false)).toBe(false);
  });

  it('skips disabled steps', () => {
    const steps = [STEPS[0], { ...STEPS[1], disabled: true }, STEPS[2]];

    expect(fpcStepReachable(steps, 0, 1, true)).toBe(false);
    expect(fpcNextStep(steps, 0, 1)).toBe(2);
    expect(fpcNextStep(steps, 2, -1)).toBe(0);
    expect(fpcNextStep(steps, 2, 1)).toBeNull();
  });
});
