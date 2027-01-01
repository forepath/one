import { TestBed } from '@angular/core/testing';

import {
  FpcConflictDialogComponent,
  type FpcConflictRow,
  provideFpcConflictDialogLabels,
} from './conflict-dialog.component';

describe('FpcConflictDialogComponent', () => {
  const rows: FpcConflictRow[] = [
    { field: 'phone', label: 'Phone', mine: '0123', current: '0456', isMine: true },
    { field: 'city', label: 'City', mine: 'Bonn', current: 'Berlin', isMine: false },
  ];
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const create = (value: FpcConflictRow[] | null) => {
    window.matchMedia ??= () => ({ matches: false, addEventListener: jest.fn() }) as unknown as MediaQueryList;
    const fixture = TestBed.createComponent(FpcConflictDialogComponent);

    fixture.componentRef.setInput('rows', value);
    fixture.detectChanges();

    return fixture.componentInstance;
  };

  it('is closed without a conflict', () => {
    create(null);

    expect(find('conflict-rows')).toBeNull();
  });

  it('shows my change next to the saved value, and only the saved one if I have changed nothing', () => {
    create(rows);

    const cells = Array.from(find('conflict-rows')?.querySelectorAll('td') ?? []).map((cell) => cell.textContent);

    expect(cells).toEqual(['0123', '0456', '—', 'Berlin']);
  });

  it('uses the texts of the application', () => {
    const labels = {
      title: 'T',
      text: 'Jemand anderes',
      field: 'F',
      mine: 'M',
      current: 'C',
      discard: 'D',
      apply: 'A',
    };

    TestBed.configureTestingModule({ providers: [provideFpcConflictDialogLabels(labels)] });
    create(rows);

    expect(document.body.textContent).toContain('Jemand anderes');
  });

  it('reports the choice', () => {
    const dialog = create(rows);
    const choices: string[] = [];

    dialog.applied.subscribe(() => choices.push('apply'));
    dialog.discarded.subscribe(() => choices.push('discard'));

    for (const id of ['conflict-apply', 'conflict-discard']) {
      (find(id)?.querySelector('button') ?? find(id))?.click();
    }

    expect(choices).toEqual(['apply', 'discard']);
  });
});
