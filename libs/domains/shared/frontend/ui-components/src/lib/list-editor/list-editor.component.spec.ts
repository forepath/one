import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  FpcListEditorAddDirective,
  FpcListEditorComponent,
  FpcListEditorItemActionsDirective,
  FpcListEditorItemDirective,
  fpcListMove,
  fpcListRemove,
  provideFpcListEditorLabels,
} from './list-editor.component';

interface Disk {
  name: string;
  tags: string[];
}

@Component({
  standalone: true,
  imports: [FpcListEditorComponent, FpcListEditorItemDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-list-editor
      class="outer"
      label="Disks"
      [(items)]="disks"
      [newItem]="newDisk"
      [itemLabel]="diskLabel"
      [min]="1"
      [max]="3"
    >
      <ng-template fpcListEditorItem let-disk let-i="index">
        <span class="disk-name">{{ disk.name }}</span>
        <!-- Nested list inside a row. -->
        <fpc-list-editor
          layout="inline"
          [ariaLabel]="'Tags of ' + disk.name"
          [items]="disk.tags"
          (itemsChange)="setTags(i, $event)"
          [newItem]="newTag"
        >
          <ng-template fpcListEditorItem let-tag>
            <span class="tag">{{ tag }}</span>
          </ng-template>
        </fpc-list-editor>
      </ng-template>
    </fpc-list-editor>
  `,
})
class HostComponent {
  readonly disks = signal<readonly Disk[]>([
    { name: 'root', tags: [] },
    { name: 'data', tags: ['fast'] },
  ]);
  readonly newDisk = (): Disk => ({ name: 'new', tags: [] });
  readonly newTag = () => 'tag';
  readonly diskLabel = (disk: Disk, index: number) => `Disk ${index + 1} · ${disk.name}`;

  setTags(index: number, tags: readonly string[]): void {
    this.disks.update((disks) => disks.map((d, i) => (i === index ? { ...d, tags: [...tags] } : d)));
  }
}

interface Rate {
  weight: string;
}

/** Read-only `rows` list with an extra per-row action (download). */
@Component({
  standalone: true,
  imports: [FpcListEditorComponent, FpcListEditorItemDirective, FpcListEditorItemActionsDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-list-editor layout="rows" label="Attachments" [items]="files" [disabled]="locked" [removable]="notFirst">
      <ng-template fpcListEditorItem [fpcListEditorItemOf]="files" let-file>{{ file }}</ng-template>
      <ng-template fpcListEditorItemActions [fpcListEditorItemActionsOf]="files" let-file>
        <button type="button" class="download" (click)="downloaded.push(file)">Download</button>
      </ng-template>
    </fpc-list-editor>
  `,
})
class ItemActionsHostComponent {
  readonly files = ['a.pdf', 'b.png'];
  locked = true;
  readonly downloaded: string[] = [];
  readonly notFirst = (_file: string, index: number): boolean => index > 0;
}

/** `rows` layout with a custom add row (picker + Attach). */
@Component({
  standalone: true,
  imports: [FpcListEditorComponent, FpcListEditorItemDirective, FpcListEditorAddDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-list-editor layout="rows" ariaLabel="Meters" [items]="meters">
      <ng-template fpcListEditorItem let-meter>{{ meter }}</ng-template>
      <div fpcListEditorAdd class="meter-picker">
        <select></select
        ><button type="button">Attach</button>
      </div>
    </fpc-list-editor>
  `,
})
class CustomAddHostComponent {
  readonly meters = ['cpu'];
}

/** `rows` layout, controlled (no `newItem`): the host owns add / remove and replaces the array. */
@Component({
  standalone: true,
  imports: [FpcListEditorComponent, FpcListEditorItemDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-list-editor
      layout="rows"
      label="Rates"
      hint="Not shown in the rows layout."
      addLabel="Add rate"
      emptyText="No rates yet."
      emptyIcon="truck"
      [items]="rates()"
      [min]="minRates"
      (add)="addRate()"
      (remove)="removeRate($event)"
    >
      <ng-template fpcListEditorItem let-rate>
        <input class="rate-input" [value]="rate.weight" />
      </ng-template>
    </fpc-list-editor>
  `,
})
class RowsHostComponent {
  readonly rates = signal<readonly Rate[]>([{ weight: '1' }, { weight: '5' }]);
  minRates = 0;
  readonly removed: number[] = [];

  addRate(): void {
    this.rates.update((rates) => [...rates, { weight: '' }]);
  }

  removeRate(index: number): void {
    this.removed.push(index);
    this.rates.update((rates) => rates.filter((_, i) => i !== index));
  }
}

describe('FpcListEditorComponent', () => {
  function render() {
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const outer = () => host.querySelector('fpc-list-editor.outer') as HTMLElement;
    const rows = () => Array.from(host.querySelectorAll('fpc-list-editor.outer > ol > li'));
    const click = (el: Element | null | undefined) => {
      (el as HTMLButtonElement).click();
      fixture.detectChanges();
    };

    return { fixture, host, outer, rows, click };
  }

  it('moves and removes with pure helpers', () => {
    expect(fpcListMove(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(fpcListMove(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
    expect(fpcListRemove(['a', 'b', 'c'], 1)).toEqual(['a', 'c']);
  });

  it('renders labelled rows with accessible row actions', () => {
    const { outer, rows } = render();

    expect(outer().getAttribute('role')).toBe('group');
    expect(outer().textContent).toContain('Disks');
    expect(rows().map((r) => r.getAttribute('aria-label'))).toEqual(['Disk 1 · root', 'Disk 2 · data']);
    expect(rows()[0].querySelector('[data-testid="fpc-list-editor-up"]')?.getAttribute('aria-label')).toBe(
      'Move Disk 1 · root up',
    );
    expect((rows()[0].querySelector('[data-testid="fpc-list-editor-up"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('adds (factory), reorders and removes rows, bounded by min / max', () => {
    const { fixture, host, rows, click } = render();
    const add = () => host.querySelector('fpc-list-editor.outer > [data-testid="fpc-list-editor-add"]');

    click(add());
    expect(fixture.componentInstance.disks().map((d) => d.name)).toEqual(['root', 'data', 'new']);
    // max = 3
    expect((add() as HTMLButtonElement).disabled).toBe(true);

    click(rows()[2].querySelector('[data-testid="fpc-list-editor-up"]'));
    expect(fixture.componentInstance.disks().map((d) => d.name)).toEqual(['root', 'new', 'data']);

    click(rows()[0].querySelector('.fpc-list-editor__item-head [data-testid="fpc-list-editor-remove"]'));
    click(rows()[0].querySelector('.fpc-list-editor__item-head [data-testid="fpc-list-editor-remove"]'));
    expect(fixture.componentInstance.disks().map((d) => d.name)).toEqual(['data']);
    // min = 1
    expect(
      (
        rows()[0].querySelector(
          '.fpc-list-editor__item-head [data-testid="fpc-list-editor-remove"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('edits nested lists inside a row', () => {
    const { fixture, rows, click } = render();
    const inner = rows()[1].querySelector('fpc-list-editor') as HTMLElement;

    expect(inner.getAttribute('aria-label')).toBe('Tags of data');
    click(inner.querySelector('[data-testid="fpc-list-editor-add"]'));
    expect(fixture.componentInstance.disks()[1].tags).toEqual(['fast', 'tag']);

    click(rows()[1].querySelector('.fpc-list-editor--inline [data-testid="fpc-list-editor-remove"]'));
    expect(fixture.componentInstance.disks()[1].tags).toEqual(['tag']);
    expect(fixture.componentInstance.disks()[0].tags).toEqual([]);
  });

  it('uses app-wide labels from provideFpcListEditorLabels', () => {
    TestBed.configureTestingModule({
      providers: [provideFpcListEditorLabels({ add: 'Hinzufügen', remove: '{label} entfernen' })],
    });

    const { host, rows } = render();

    expect(host.querySelector('fpc-list-editor.outer > [data-testid="fpc-list-editor-add"]')?.textContent).toContain(
      'Hinzufügen',
    );
    expect(
      rows()[0]
        .querySelector('.fpc-list-editor__item-head [data-testid="fpc-list-editor-remove"]')
        ?.getAttribute('aria-label'),
    ).toBe('Disk 1 · root entfernen');
  });

  describe('rows layout', () => {
    function renderRows() {
      const fixture = TestBed.createComponent(RowsHostComponent);

      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const box = () => host.querySelector('.fpc-list-editor__box') as HTMLElement;
      const rows = () => Array.from(host.querySelectorAll('.fpc-list-editor__item--row'));
      const click = (el: Element | null | undefined) => {
        (el as HTMLButtonElement).click();
        fixture.detectChanges();
      };

      return { fixture, host, box, rows, click };
    }

    it('renders the entries in one box with the add action in its header, with a trash remove and no move buttons', () => {
      const { box, rows } = renderRows();

      expect(rows()).toHaveLength(2);
      // The muted add button sits in the box header (header action tier), not under the rows.
      expect(
        box().querySelector('.fpc-list-editor__box-header [data-testid="fpc-list-editor-add"]')?.classList,
      ).toContain('btn-dark');
      expect(rows()[0].querySelector('[data-testid="fpc-list-editor-up"]')).toBeNull();

      const remove = rows()[0].querySelector('[data-testid="fpc-list-editor-remove"]') as HTMLElement;

      expect(remove.classList).toContain('btn-outline-danger');
      // The label is the box header; no count / hint lines around the box.
      expect(box().firstElementChild?.classList).toContain('fpc-list-editor__box-header');
      expect(box().firstElementChild?.textContent?.trim()).toBe('Rates');
      expect(
        box().closest('fpc-list-editor')?.querySelector('.fpc-list-editor__count, .fpc-list-editor__hint'),
      ).toBeNull();
      // Icon-only add, named by its label.
      expect(box().querySelector('[data-testid="fpc-list-editor-add"]')?.getAttribute('aria-label')).toBe('Add rate');
      expect(remove.querySelector('.bi-trash')).not.toBeNull();
    });

    it('is controlled without newItem: add / remove only emit, the host replaces the items', () => {
      const { fixture, box, rows, click } = renderRows();

      click(box().querySelector('[data-testid="fpc-list-editor-add"]'));
      expect(fixture.componentInstance.rates()).toHaveLength(3);
      expect(rows()).toHaveLength(3);

      click(rows()[0].querySelector('[data-testid="fpc-list-editor-remove"]'));
      expect(fixture.componentInstance.removed).toEqual([0]);
      expect(fixture.componentInstance.rates().map((r) => r.weight)).toEqual(['5', '']);
      expect(rows()).toHaveLength(2);
    });

    it('shows the empty state in the box when there are no entries', () => {
      const { fixture, box, click, rows } = renderRows();

      click(rows()[0].querySelector('[data-testid="fpc-list-editor-remove"]'));
      click(rows()[0].querySelector('[data-testid="fpc-list-editor-remove"]'));

      expect(fixture.componentInstance.rates()).toHaveLength(0);
      expect(box().querySelector('fpc-empty-state')?.textContent).toContain('No rates yet.');
      expect(box().querySelector('fpc-empty-state .bi-truck')).not.toBeNull();
      expect(box().querySelector('[data-testid="fpc-list-editor-add"]')).not.toBeNull();
    });

    it('renders a projected add row in place of the add button, closing the box', () => {
      const fixture = TestBed.createComponent(CustomAddHostComponent);

      fixture.detectChanges();

      const box = (fixture.nativeElement as HTMLElement).querySelector('.fpc-list-editor__box') as HTMLElement;

      expect(box.querySelector('[data-testid="fpc-list-editor-add"]')).toBeNull();
      expect(box.lastElementChild?.querySelector('.meter-picker')).not.toBeNull();
    });

    it('keeps extra row actions when read only, without add / remove', () => {
      const fixture = TestBed.createComponent(ItemActionsHostComponent);

      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const downloads = host.querySelectorAll<HTMLButtonElement>('.fpc-list-editor__actions .download');

      expect(downloads).toHaveLength(2);
      expect(host.querySelector('[data-testid="fpc-list-editor-remove"]')).toBeNull();
      expect(host.querySelector('[data-testid="fpc-list-editor-add"]')).toBeNull();
      downloads[1].click();
      expect(fixture.componentInstance.downloaded).toEqual(['b.png']);
    });

    it('hides Remove on rows that are not removable', () => {
      const fixture = TestBed.createComponent(ItemActionsHostComponent);

      fixture.componentInstance.locked = false;
      fixture.detectChanges();

      const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.fpc-list-editor__item--row'));

      expect(rows[0].querySelector('[data-testid="fpc-list-editor-remove"]')).toBeNull();
      expect(rows[1].querySelector('[data-testid="fpc-list-editor-remove"]')).not.toBeNull();
    });
  });
});
