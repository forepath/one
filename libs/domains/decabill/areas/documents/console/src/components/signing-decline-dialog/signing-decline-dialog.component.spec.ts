import { TestBed } from '@angular/core/testing';

import { SigningDeclineDialogComponent } from './signing-decline-dialog.component';

describe('SigningDeclineDialogComponent', () => {
  it('needs a reason and closes with it', () => {
    const fixture = TestBed.createComponent(SigningDeclineDialogComponent);
    const dialog = fixture.componentInstance;
    const reasons: string[] = [];

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    dialog.declined.subscribe((reason) => reasons.push(reason));

    dialog.reason.set('  ');
    dialog.submit();
    expect(dialog.open()).toBe(true);

    dialog.reason.set(' Wrong terms ');
    dialog.submit();
    expect(reasons).toEqual(['Wrong terms']);
    expect(dialog.open()).toBe(false);
  });
});
