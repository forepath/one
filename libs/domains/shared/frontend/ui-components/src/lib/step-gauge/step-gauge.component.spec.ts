import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcStepGaugeComponent } from './step-gauge.component';

describe('FpcStepGaugeComponent', () => {
  let fixture: ComponentFixture<FpcStepGaugeComponent>;
  let host: HTMLElement;
  const segments = () => Array.from(host.querySelectorAll('.fpc-step-gauge__segment'));
  const filled = () => segments().map((path) => path.classList.contains('fpc-step-gauge__segment--filled'));
  const render = (inputs: Record<string, unknown>) => {
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(FpcStepGaugeComponent);
    host = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('label', 'Your account');
  });

  it('fills the segments up to the current step and names it as text', () => {
    render({ steps: 4, step: 3, stepLabel: 'Good', tone: 'success' });
    expect(filled()).toEqual([true, true, true, false]);
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Your account: Good');
    expect(host.getAttribute('data-tone')).toBe('success');
    expect(host.textContent?.trim()).toBe('Good');
  });

  it('spans the half circle from left to right', () => {
    render({ steps: 3 });

    const paths = segments().map((path) => path.getAttribute('d') ?? '');

    expect(paths).toHaveLength(3);
    expect(paths[0].startsWith('M 5.00 60.00')).toBe(true);
    expect(paths[2].endsWith('115.00 60.00')).toBe(true);
  });

  it('shows no step while loading, at the same size', () => {
    render({ step: 2, stepLabel: 'Good', loading: true, size: 160 });
    expect(filled()).toEqual([false, false, false, false]);
    expect(host.textContent?.trim()).toBe('');
    expect(host.getAttribute('aria-busy')).toBe('true');
    expect(host.getAttribute('aria-label')).toBe('Your account');
    expect(host.style.width).toBe('160px');
  });
});
