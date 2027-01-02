import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DraftComparison } from '../../utils/draft-comparison.utils';

import { DraftConflictComponent } from './draft-conflict.component';

describe('DraftConflictComponent', () => {
  it('announces changes of somebody else and lets the person choose', () => {
    const draft = signal<{ name: string } | null>(null);
    const entry = signal<{ entryVersion: string; name: string } | null>({ entryVersion: '1', name: 'A' });
    const comparison = new DraftComparison({
      draft,
      entry,
      saving: signal(false),
      draftOf: ({ name }: { name: string }) => ({ name }),
      fieldsOf: (value) => value,
      fromFields: (fields) => fields,
    });
    const fixture = TestBed.createComponent(DraftConflictComponent);
    const find = (name: string) => document.body.querySelector<HTMLElement>(`[data-testid="${name}"]`);

    comparison.start({ entryVersion: '1', name: 'A' });
    fixture.componentRef.setInput('comparison', comparison);
    fixture.detectChanges();
    expect(find('doc-changed-elsewhere')).toBeNull();

    draft.set({ name: 'Mine' });
    entry.set({ entryVersion: '2', name: 'Other' });
    fixture.detectChanges();
    find('doc-compare')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(find('conflict-rows')?.textContent).toMatch(/Name[\s\S]*Mine[\s\S]*Other/);

    find('conflict-discard')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(draft()).toEqual({ name: 'Other' });
    expect(find('doc-changed-elsewhere')).toBeNull();
  });
});
