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

  it('shows required modules locked with the required-module hint', () => {
    const { fixture, host, el } = render();

    host.declared.set([{ addonId: 'd', mandatory: true, declared: true, dependency: true }]);
    fixture.detectChanges();

    const hint = el.querySelector('[data-testid="child-addon-d"] [data-testid="child-addon-declared-hint"]');

    expect(hint?.textContent).toContain('Required by the module');
    expect((el.querySelector('#testChildAddon_d') as HTMLInputElement).disabled).toBe(true);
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

  it('searches the add-ons and select-all includes or removes only the shown, admin-managed ones', () => {
    const { el, fixture, host } = render();
    const input = el.querySelector('[data-testid="testChildAddons-search"] input') as HTMLInputElement;
    const selectAll = () => el.querySelector('#testChildAddons-all') as HTMLInputElement;
    const search = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const clickAll = () => {
      selectAll().click();
      const last = host.changes.at(-1) as ChildAddonSelection;

      host.childAddonIds.set(last.childAddonIds);
      host.mandatoryChildAddonIds.set(last.mandatoryChildAddonIds);
      fixture.detectChanges();

      return last;
    };

    expect(el.querySelector('[data-testid="testChildAddons-count"]')?.textContent).toContain('2 of 3 selected');

    search('Addon b');
    expect(el.querySelector('[data-testid="child-addon-a"]')).toBeNull();
    expect(el.querySelector('[data-testid="child-addon-b"]')).not.toBeNull();
    expect(clickAll()).toEqual({ childAddonIds: ['a', 'b'], mandatoryChildAddonIds: ['a'] });
    expect(selectAll().checked).toBe(true);

    search('');
    expect(selectAll().checked).toBe(true);
    expect(clickAll()).toEqual({ childAddonIds: [], mandatoryChildAddonIds: [] });
    expect((el.querySelector('#testChildAddon_d') as HTMLInputElement).checked).toBe(true);
  });

  it('shows an empty hint without addons', () => {
    const { el, fixture, host } = render();

    host.addons.set([]);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid$="ChildAddons-no-items"]')).not.toBeNull();
  });
});
