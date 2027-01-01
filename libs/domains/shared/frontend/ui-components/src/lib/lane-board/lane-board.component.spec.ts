import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcTableCellDirective } from '../data-table/data-table.component';

import { FpcLaneBoardComponent } from './lane-board.component';
import type { FpcLaneMoveEvent } from './lane-board.types';

interface Card {
  id: string;
  title: string;
}

@Component({
  imports: [FpcLaneBoardComponent, FpcTableCellDirective],
  template: `
    <fpc-lane-board
      testId="cards"
      dropGroup="cards"
      [lanes]="lanes"
      [rows]="rows()"
      [filteredLanes]="filtered()"
      [columns]="columns"
      [rowId]="rowId"
      [rowMenu]="menu"
      [rowDraggable]="draggable()"
      [loading]="loading()"
      emptyText="Drop cards here"
      noMatchText="No search results"
      [(selectedLane)]="selected"
      (rowActivate)="opened.push($event.id)"
      (rowAction)="actions.push($event.item.id + ':' + $event.row.id)"
      (rowMove)="moves.push($event)"
    >
      <span fpcLaneBoardToolbar data-testid="toolbar">Search</span>
      <ng-template fpcTableCell="title" let-row let-value="value"
        ><b>{{ row.id }}: {{ value }}</b></ng-template
      >
    </fpc-lane-board>
  `,
})
class HostComponent {
  readonly lanes = [
    { id: 'todo', label: 'To do' },
    { id: 'done', label: 'Done' },
  ];
  readonly columns = [{ id: 'title', header: 'Title', value: (row: Card) => row.title }];
  readonly rowId = (row: Card): string => row.id;
  readonly menu = () => [{ id: 'open', label: 'Open' }];
  readonly rows = signal<Record<string, Card[]> | null>({ todo: [{ id: 'a', title: 'Alpha' }] });
  readonly filtered = signal<string[]>([]);
  readonly draggable = signal<boolean | ((row: Card) => boolean)>(true);
  readonly loading = signal(false);
  readonly selected = signal('todo');
  readonly opened: string[] = [];
  readonly actions: string[] = [];
  readonly moves: FpcLaneMoveEvent<Card>[] = [];
}

describe('FpcLaneBoardComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const root = (): HTMLElement => fixture.nativeElement;
  const lane = (id: string): HTMLElement =>
    root().querySelector(`[data-testid="cards-lane-table"][data-lane="${id}"]`) as HTMLElement;
  const card = (id: string): HTMLElement => lane(id).querySelector('tr.fpc-data-table__row') as HTMLElement;
  const body = (id: string): HTMLElement =>
    lane(id).querySelector('[data-testid="fpc-data-table-scroller"]') as HTMLElement;
  const fire = (target: HTMLElement, type: string): boolean =>
    target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows the names, the toolbar and the cards of each lane with the cells of the page', () => {
    expect(root().querySelector('[data-testid="cards-lane-heads"]')?.textContent).toContain('To do');
    expect(root().querySelector('[data-testid="toolbar"]')).not.toBeNull();
    expect(card('todo').querySelector('b')?.textContent).toBe('a: Alpha');
    expect(card('done')).toBeNull();
  });

  it('opens a card on click', () => {
    card('todo').click();
    expect(host.opened).toEqual(['a']);
  });

  it('tells an empty lane from one whose cards are hidden by the search', () => {
    expect(lane('done').textContent).toContain('Drop cards here');

    host.filtered.set(['done']);
    fixture.detectChanges();

    expect(lane('done').textContent).toContain('No search results');
  });

  it('reports a card that was dropped on another lane', () => {
    fire(card('todo'), 'dragstart');
    fire(body('done'), 'dragover');
    fire(body('done'), 'drop');

    expect(host.moves).toEqual([{ row: { id: 'a', title: 'Alpha' }, fromLane: 'todo', toLane: 'done' }]);
  });

  it('does not report a card that stays in its lane', () => {
    fire(card('todo'), 'dragstart');
    fire(body('todo'), 'dragover');
    fire(body('todo'), 'drop');

    expect(host.moves).toEqual([]);
  });

  it('leaves it to the page which cards can be dragged', () => {
    host.draggable.set((row) => row.id !== 'a');
    fixture.detectChanges();

    expect(card('todo').getAttribute('draggable')).not.toBe('true');
  });

  it('shows the lane of the chosen tab on small screens, and ignores unknown ones', () => {
    const board = fixture.debugElement.children[0].componentInstance as { selectLane(id: string | null): void };

    board.selectLane('done');
    fixture.detectChanges();
    expect(host.selected()).toBe('done');
    expect(lane('todo').closest('fpc-section-column')?.classList).toContain('d-none');
    expect(lane('done').closest('fpc-section-column')?.classList).not.toContain('d-none');

    board.selectLane('other');
    board.selectLane(null);
    expect(host.selected()).toBe('done');
  });

  it('shows a spinner while loading, and nothing before the first cards are there', () => {
    host.loading.set(true);
    fixture.detectChanges();
    expect(root().querySelector('fpc-spinner')).not.toBeNull();
    expect(lane('todo')).toBeNull();

    host.loading.set(false);
    host.rows.set(null);
    fixture.detectChanges();
    expect(root().querySelector('fpc-spinner')).toBeNull();
    expect(lane('todo')).toBeNull();
  });
});
