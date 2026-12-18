import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { FpcMultiSelectComponent, FpcMultiSelectOption } from './multi-select.component';

const options: FpcMultiSelectOption[] = Array.from({ length: 9 }, (_, index) => ({
  value: `p${index}`,
  label: `Plan ${index}`,
}));

@Component({
  standalone: true,
  imports: [FpcMultiSelectComponent, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<fpc-multi-select
    controlId="fpc-multi-select-test"
    [formControl]="control"
    [options]="options()"
    [selectAll]="selectAll()"
  />`,
})
class HostComponent {
  readonly control = new FormControl<string[]>(['p3'], { nonNullable: true });
  readonly options = signal(options);
  readonly selectAll = signal(true);
}

describe('FpcMultiSelectComponent', () => {
  function render() {
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();

    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('shows the form value as checks and writes toggles back in option order', () => {
    const { fixture, host } = render();
    const check = (value: string) => host.querySelector(`#fpc-multi-select-test-${value}`) as HTMLInputElement;

    expect(check('p3').checked).toBe(true);
    check('p1').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toEqual(['p1', 'p3']);

    check('p3').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toEqual(['p1']);
  });

  it('selects all shown options in option order and can turn select-all off', () => {
    const { fixture, host } = render();
    const search = host.querySelector('[data-testid="fpc-multi-select-test-search"] input') as HTMLInputElement;

    search.value = 'plan 8';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (host.querySelector('#fpc-multi-select-test-all') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toEqual(['p3', 'p8']);

    fixture.componentInstance.selectAll.set(false);
    fixture.detectChanges();
    expect(host.querySelector('#fpc-multi-select-test-all')).toBeNull();
  });

  it('filters the list and follows the form disabled state', () => {
    const { fixture, host } = render();
    const search = host.querySelector('[data-testid="fpc-multi-select-test-search"] input') as HTMLInputElement;

    search.value = 'plan 8';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(host.querySelectorAll('.fpc-check-picker__row')).toHaveLength(1);

    fixture.componentInstance.control.disable();
    fixture.detectChanges();
    expect((host.querySelector('#fpc-multi-select-test-p8') as HTMLInputElement).disabled).toBe(true);
  });
});
