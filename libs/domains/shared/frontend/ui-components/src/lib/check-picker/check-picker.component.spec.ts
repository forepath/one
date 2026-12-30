import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  FpcCheckPickerComponent,
  FpcCheckPickerRowDirective,
  FpcCheckPickerMemo,
  filterFpcCheckPickerItems,
  provideFpcCheckPickerLabels,
  type FpcCheckPickerItem,
} from './check-picker.component';

const ITEMS: FpcCheckPickerItem[] = [
  { id: 'a', label: 'Alpha', hint: 'First letter', code: 'alpha:read' },
  { id: 'b', label: 'Beta', keywords: 'second' },
  { id: 'c', label: 'Gamma', disabled: true },
];

describe('FpcCheckPickerComponent', () => {
  const create = (inputs: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(FpcCheckPickerComponent);
    const changes: string[][] = [];
    const toggles: Array<{ id: string; checked: boolean }> = [];
    const bulk: Array<{ ids: string[]; checked: boolean }> = [];

    fixture.componentRef.setInput('idPrefix', 'pick');

    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }

    fixture.componentInstance.selectedChange.subscribe((value) => changes.push(value));
    fixture.componentInstance.toggled.subscribe((value) => toggles.push(value));
    fixture.componentInstance.selectAllChanged.subscribe((value) => bulk.push(value));
    fixture.detectChanges();

    return { fixture, host: fixture.nativeElement as HTMLElement, changes, toggles, bulk };
  };

  it('memo keeps the previous reference while the value is equal', () => {
    const memo = new FpcCheckPickerMemo();
    const first = memo.stable('a', ['x', 'y']);

    expect(memo.stable('a', ['x', 'y'])).toBe(first);
    expect(memo.stable('a', ['x'])).toEqual(['x']);
    expect(memo.stable('b', ['x', 'y'])).not.toBe(first);
  });

  it('searches only the searchText when an item sets one', () => {
    const items = [
      { id: 'files:admin', label: 'Files: Admin', hint: 'Documents and uploads', searchText: 'files:admin Files' },
    ];

    expect(filterFpcCheckPickerItems(items, 'documents')).toEqual([]);
    expect(filterFpcCheckPickerItems(items, 'FILES')).toHaveLength(1);
  });

  it('filters by label, hint, code, keywords and id, every word must match', () => {
    expect(filterFpcCheckPickerItems(ITEMS, 'alp read').map((item) => item.id)).toEqual(['a']);
    expect(filterFpcCheckPickerItems(ITEMS, 'second').map((item) => item.id)).toEqual(['b']);
    expect(filterFpcCheckPickerItems(ITEMS, '  ').map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(filterFpcCheckPickerItems(ITEMS, 'zzz')).toEqual([]);
  });

  it('renders rows, the code line and the selected count', () => {
    const { host } = create({ items: ITEMS, selected: ['a'] });

    expect(host.querySelectorAll('.fpc-check-picker__row')).toHaveLength(3);
    expect(host.querySelector('code')?.textContent).toContain('alpha:read');
    expect(host.querySelector('[data-testid=pick-count]')?.textContent).toContain('1 of 3 selected');
    expect((host.querySelector('#pick-a') as HTMLInputElement).checked).toBe(true);
    expect((host.querySelector('#pick-c') as HTMLInputElement).disabled).toBe(true);
  });

  it('shows an empty list as an empty state inside the bordered frame (no select-all, no search)', () => {
    const { host } = create({ items: [], emptyText: 'No environments yet.', emptyIcon: 'hdd-network' });
    const frame = host.querySelector('[data-testid=pick-picker]') as HTMLElement;

    expect(frame.classList).toContain('border');
    expect(frame.querySelector('[data-testid=pick-no-items]')?.textContent).toContain('No environments yet.');
    expect(frame.querySelector('.bi-hdd-network')).not.toBeNull();
    expect(host.querySelector('[data-testid=pick-search]')).toBeNull();
    expect(host.querySelector('[data-testid=pick-all]')).toBeNull();
  });

  it('keeps the normal picker when items exist, and without emptyText for an empty list', () => {
    expect(
      create({ items: ITEMS, emptyText: 'No environments yet.' }).host.querySelector('[data-testid=pick-no-items]'),
    ).toBeNull();
    expect(create({ items: [] }).host.querySelector('[data-testid=pick-search]')).not.toBeNull();
  });

  it('emits single toggles and never toggles disabled rows', () => {
    const { fixture, changes, toggles } = create({ items: ITEMS, selected: ['a'] });

    fixture.componentInstance.toggle('b', true);
    fixture.componentInstance.toggle('c', true);
    fixture.componentInstance.toggle('a', true);

    expect(toggles).toEqual([{ id: 'b', checked: true }]);
    expect(changes).toEqual([['a', 'b']]);
  });

  it('select-all affects only the shown, enabled entries and reflects their state', () => {
    const { fixture, host, changes, bulk } = create({ items: ITEMS, selected: [] });

    fixture.componentInstance['search'].set('beta');
    fixture.detectChanges();
    fixture.componentInstance.toggleAllShown(true);

    expect(bulk).toEqual([{ ids: ['b'], checked: true }]);
    expect(changes).toEqual([['b']]);

    fixture.componentRef.setInput('selected', ['b']);
    fixture.componentInstance['search'].set('');
    fixture.detectChanges();

    const all = host.querySelector('#pick-all') as HTMLInputElement;

    // a unselected, b selected, c disabled (ignored): partly selected.
    expect(all.checked).toBe(false);
    expect(all.indeterminate).toBe(true);
  });

  it('hides select-all when turned off and shows the no-matches text', () => {
    const { fixture, host } = create({ items: ITEMS, selectAll: false, noMatchesText: 'Nothing here' });

    expect(host.querySelector('#pick-all')).toBeNull();

    fixture.componentInstance['search'].set('zzz');
    fixture.detectChanges();

    expect(host.querySelector('[data-testid=pick-empty]')?.textContent).toContain('Nothing here');
  });

  it('does nothing while disabled', () => {
    const { fixture, changes } = create({ items: ITEMS, disabled: true });

    fixture.componentInstance.toggle('a', true);
    fixture.componentInstance.toggleAllShown(true);

    expect(changes).toEqual([]);
  });

  it('uses app-wide labels', () => {
    TestBed.configureTestingModule({
      providers: [provideFpcCheckPickerLabels({ selectedCount: (s, t) => `${s}/${t} gewählt` })],
    });

    const { host } = create({ items: ITEMS, selected: ['a', 'b'] });

    expect(host.querySelector('[data-testid=pick-count]')?.textContent).toContain('2/3 gewählt');
  });

  it('renders a projected row template with toggle context', () => {
    @Component({
      standalone: true,
      imports: [FpcCheckPickerComponent, FpcCheckPickerRowDirective],
      template: `<fpc-check-picker
        idPrefix="custom"
        [items]="items"
        [selected]="selected()"
        (selectedChange)="selected.set($event)"
      >
        <ng-template fpcCheckPickerRow let-item let-checked="checked" let-toggle="toggle">
          <button type="button" class="row-btn" (click)="toggle(!checked)">{{ item.label }} {{ checked }}</button>
        </ng-template>
      </fpc-check-picker>`,
    })
    class HostComponent {
      readonly items = ITEMS;
      readonly selected = signal<string[]>([]);
    }

    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.row-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selected()).toEqual(['a']);
    expect(fixture.nativeElement.querySelector('.row-btn').textContent).toContain('Alpha true');
  });

  it('leaves entries that must be chosen on their own out of select-all', () => {
    const { fixture, changes } = create({
      selected: [],
      items: [
        { id: 'a', label: 'Alpha' },
        { id: 'x', label: 'Special', excludeFromSelectAll: true },
      ],
    });

    fixture.componentInstance.toggleAllShown(true);
    expect(changes.at(-1)).toEqual(['a']);

    fixture.componentRef.setInput('selected', ['a', 'x']);
    fixture.detectChanges();
    fixture.componentInstance.toggleAllShown(false);
    expect(changes.at(-1)).toEqual([]);
  });
});
