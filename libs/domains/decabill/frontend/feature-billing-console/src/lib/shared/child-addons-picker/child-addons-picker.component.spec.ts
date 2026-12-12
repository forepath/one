import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AddonResponse, ChildAddonLink } from '@forepath/decabill/frontend/data-access-billing-console';

import type { ChildAddonSelection } from './child-addon-selection';
import { ChildAddonsPickerComponent } from './child-addons-picker.component';

const addon = (id: string): AddonResponse => ({ id, key: `key_${id}`, name: `Addon ${id}` }) as AddonResponse;

@Component({
  standalone: true,
  imports: [ChildAddonsPickerComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<framework-child-addons-picker
    idPrefix="test"
    [addons]="addons()"
    [childAddonIds]="childAddonIds()"
    [mandatoryChildAddonIds]="mandatoryChildAddonIds()"
    [declared]="declared()"
    (selectionChange)="changes.push($event)"
  />`,
})
class HostComponent {
  readonly addons = signal<AddonResponse[]>([addon('a'), addon('b'), addon('d')]);
  readonly childAddonIds = signal<string[]>(['a']);
  readonly mandatoryChildAddonIds = signal<string[]>(['a']);
  readonly declared = signal<ChildAddonLink[]>([{ addonId: 'd', mandatory: true, declared: true }]);
  readonly changes: ChildAddonSelection[] = [];
}

describe('ChildAddonsPickerComponent', () => {
  function render() {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();

    const picker = fixture.debugElement.children[0].componentInstance as ChildAddonsPickerComponent;

    return { fixture, host: fixture.componentInstance, picker, el: fixture.nativeElement as HTMLElement };
  }

  it('shows declared children ticked and disabled with the hint', () => {
    const { el } = render();
    const declaredCheck = el.querySelector('#testChildAddon_d') as HTMLInputElement;
    const declaredMandatory = el.querySelector('#testChildAddonMandatory_d') as HTMLInputElement;

    expect(declaredCheck.checked).toBe(true);
    expect(declaredCheck.disabled).toBe(true);
    expect(declaredMandatory.checked).toBe(true);
    expect(declaredMandatory.disabled).toBe(true);
    const hint = el.querySelector('[data-testid="child-addon-d"] [data-testid="child-addon-declared-hint"]');

    expect(hint?.textContent).toContain('Declared by module');
    expect(el.querySelector('#testChildAddonMandatory_b')).toBeNull();
  });

  it('emits the toggled selection and ignores declared children', () => {
    const { host, picker } = render();

    picker.onIncludeChange('a', false);
    picker.onMandatoryChange('b', true);
    picker.onIncludeChange('d', false);

    expect(host.changes).toEqual([
      { childAddonIds: [], mandatoryChildAddonIds: [] },
      { childAddonIds: ['a', 'b'], mandatoryChildAddonIds: ['a', 'b'] },
    ]);
  });

  it('shows an empty hint without addons', () => {
    const { el, fixture, host } = render();

    host.addons.set([]);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="child-addons-empty"]')).not.toBeNull();
  });
});
