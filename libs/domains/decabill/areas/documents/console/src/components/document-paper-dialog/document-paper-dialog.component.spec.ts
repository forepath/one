import { TestBed } from '@angular/core/testing';

import { DocumentPaperDialogComponent } from './document-paper-dialog.component';

describe('DocumentPaperDialogComponent', () => {
  it('marks the fields of the party and hands over what was captured', () => {
    const fixture = TestBed.createComponent(DocumentPaperDialogComponent);
    const dialog = fixture.componentInstance;
    const capture = { scan: new File(['x'], 'scan.pdf'), signatureImage: 'data:a', initialsImage: null };
    const submitted: unknown[] = [];
    const field = { type: 'signature', required: true, areas: [] };

    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('party', { id: 'p1', roleKey: 'client' });
    fixture.componentRef.setInput('documentFields', [
      { ...field, fieldKey: 'a', roleKey: 'client' },
      { ...field, fieldKey: 'b', roleKey: 'provider' },
    ]);
    fixture.detectChanges();
    dialog.submitted.subscribe((value) => submitted.push(value));

    expect(dialog.fields().map(({ key, own }) => [key, own])).toEqual([
      ['a', true],
      ['b', false],
    ]);
    dialog.submit();
    expect(submitted).toEqual([]);

    dialog.capture.set(capture);
    dialog.submit();
    expect(submitted).toEqual([capture]);
  });
});
