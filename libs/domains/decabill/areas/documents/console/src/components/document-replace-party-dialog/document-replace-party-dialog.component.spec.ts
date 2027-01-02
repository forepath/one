import { TestBed } from '@angular/core/testing';

import { DocumentReplacePartyDialogComponent } from './document-replace-party-dialog.component';

describe('DocumentReplacePartyDialogComponent', () => {
  function create() {
    const fixture = TestBed.createComponent(DocumentReplacePartyDialogComponent);
    const replaced: unknown[] = [];

    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('party', { id: 'p1', kind: 'external' });
    fixture.detectChanges();
    fixture.componentInstance.replaced.subscribe((value) => replaced.push(value));

    return { dialog: fixture.componentInstance, replaced };
  }

  it('needs name and email of people without an account', () => {
    const { dialog, replaced } = create();

    dialog.patch({ name: ' New ', email: 'nonsense' });
    dialog.submit();
    expect(replaced).toEqual([]);

    dialog.patch({ email: ' new@example.com ', reason: ' Left ' });
    dialog.submit();
    expect(replaced).toEqual([{ kind: 'external', name: 'New', email: 'new@example.com', reason: 'Left' }]);
    expect(dialog.open()).toBe(false);
  });

  it('sends only the account of accounts', () => {
    const { dialog, replaced } = create();

    dialog.patch({ kind: 'customer', userId: 'u1' });
    dialog.submit();
    expect(replaced).toEqual([{ kind: 'customer', userId: 'u1' }]);
    expect(dialog.rolesFor('customer')).toEqual(['user']);
    expect(dialog.rolesFor('employee')).toEqual(['admin', 'manager']);
  });
});
