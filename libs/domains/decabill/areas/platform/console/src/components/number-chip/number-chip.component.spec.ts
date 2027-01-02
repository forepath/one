import { TestBed } from '@angular/core/testing';
import { fpcCopyText } from '@forepath/shared/frontend/ui-components';

import { NumberChipComponent } from './number-chip.component';

jest.mock('@forepath/shared/frontend/ui-components', () => ({
  ...jest.requireActual('@forepath/shared/frontend/ui-components'),
  fpcCopyText: jest.fn(),
}));

describe('NumberChipComponent', () => {
  const create = (isEmployee = false) => {
    const fixture = TestBed.createComponent(NumberChipComponent);

    fixture.componentRef.setInput('number', 'K-100');
    fixture.componentRef.setInput('isEmployee', isEmployee);
    fixture.detectChanges();

    return { fixture, chip: fixture.nativeElement.querySelector('[data-testid="top-bar-customer-number"]') };
  };

  afterEach(() => jest.useRealTimers());

  it('names the kind of number', () => {
    const { fixture, chip } = create(true);

    chip.click();
    fixture.detectChanges();
    expect(chip.textContent).toContain('Employee number copied');
  });

  it('copies the number and shows it for a moment', () => {
    jest.useFakeTimers();
    const { fixture, chip } = create();

    chip.click();
    fixture.detectChanges();
    expect(fpcCopyText).toHaveBeenCalledWith('K-100');
    expect(chip.title).toBe('Customer number copied');
    expect(chip.querySelector('.bi-check2')).not.toBeNull();

    jest.advanceTimersByTime(1500);
    fixture.detectChanges();
    expect(chip.querySelector('.bi-hash')).not.toBeNull();
  });

  it('shows the copy icon under the pointer', () => {
    const { fixture, chip } = create();

    chip.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    expect(chip.querySelector('.bi-copy')).not.toBeNull();

    chip.dispatchEvent(new Event('mouseleave'));
    fixture.detectChanges();
    expect(chip.querySelector('.bi-copy')).toBeNull();
  });
});
