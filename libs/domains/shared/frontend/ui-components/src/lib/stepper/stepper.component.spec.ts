import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { FpcStep } from '../steps/steps.utils';

import { FpcStepperComponent } from './stepper.component';

const steps: FpcStep[] = [
  { id: 'general', label: 'General' },
  { id: 'source', label: 'Source', invalid: true },
  { id: 'hardware', label: 'Hardware', optional: true },
  { id: 'review', label: 'Review' },
];

describe('FpcStepperComponent', () => {
  let fixture: ComponentFixture<FpcStepperComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(FpcStepperComponent);
    host = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('steps', steps);
    fixture.detectChanges();
  });

  function button(id: string): HTMLButtonElement {
    return host.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement;
  }

  it('moves forward over valid steps only (linear)', () => {
    expect(button('fpc-stepper-back').disabled).toBe(true);
    button('fpc-stepper-next').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe(1);
    expect(button('fpc-stepper-next').disabled).toBe(true);
    expect((host.querySelector('[data-step-id="review"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('finishes on the last step once every step is valid', () => {
    const finished: number[] = [];

    fixture.componentInstance.finished.subscribe(() => finished.push(1));
    fixture.componentRef.setInput(
      'steps',
      steps.map((step) => ({ ...step, invalid: false })),
    );
    fixture.componentRef.setInput('active', 3);
    fixture.detectChanges();

    button('fpc-stepper-finish').click();
    expect(finished).toHaveLength(1);
    expect(host.querySelector('[aria-current="step"]')?.textContent).toContain('Review');
  });

  it('jumps back via the header and computes reachability', () => {
    fixture.componentRef.setInput('active', 2);
    fixture.detectChanges();
    (host.querySelector('[data-step-id="general"]') as HTMLButtonElement).click();
    expect(fixture.componentInstance.active()).toBe(0);
  });

  it('skips steps that are switched off', () => {
    fixture.componentRef.setInput('steps', [{ ...steps[0] }, { ...steps[1], disabled: true }, steps[3]]);
    fixture.detectChanges();
    expect(button('fpc-stepper-next').disabled).toBe(false);

    button('fpc-stepper-next').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe(2);

    button('fpc-stepper-back').click();
    expect(fixture.componentInstance.active()).toBe(0);
  });

  it('locks every button while something is running', () => {
    fixture.componentRef.setInput('active', 1);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();

    const buttons = Array.from(host.querySelectorAll('button'));

    expect(buttons.every((element) => element.disabled)).toBe(true);
    expect(button('fpc-stepper-next').querySelector('fpc-spinner')).not.toBeNull();
    expect(fixture.componentInstance.goTo(0)).toBe(false);
  });

  it('can be left on the first step', () => {
    const exited = jest.fn();

    fixture.componentInstance.exited.subscribe(exited);
    fixture.componentRef.setInput('exitLabel', 'Back to the list');
    fixture.detectChanges();
    button('fpc-stepper-exit').click();
    expect(exited).toHaveBeenCalled();

    fixture.componentRef.setInput('active', 1);
    fixture.detectChanges();
    expect(button('fpc-stepper-exit')).toBeNull();
    expect(button('fpc-stepper-back').disabled).toBe(false);
  });
});
