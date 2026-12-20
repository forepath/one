import { TestBed } from '@angular/core/testing';

import { DocumentVersionsDialogComponent } from './document-versions-dialog.component';

describe('DocumentVersionsDialogComponent', () => {
  it('lists versions and emits specimen downloads per language', async () => {
    TestBed.configureTestingModule({});

    const fixture = TestBed.createComponent(DocumentVersionsDialogComponent);
    const specimens: unknown[] = [];

    fixture.componentRef.setInput('specimens', true);
    fixture.componentRef.setInput('versions', [
      { id: 'v2', number: 'TPL-00001', version: 2, languages: ['en', 'de'], publishedAt: '2026-12-19T10:00:00Z' },
    ]);
    fixture.componentInstance.open.set(true);
    fixture.componentInstance.specimen.subscribe((event) => specimens.push(event));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = document.body;

    expect(root.textContent).toContain('TPL-00001 v2');
    root.querySelector<HTMLElement>('[data-testid="doc-specimen-de"] button')?.click();
    expect(specimens).toEqual([{ versionId: 'v2', language: 'de' }]);
    expect(fixture.componentInstance.allColumns().map((column) => column.id)).toContain('specimen');
  });

  it('has no specimen column for building blocks', () => {
    TestBed.configureTestingModule({});

    const fixture = TestBed.createComponent(DocumentVersionsDialogComponent);

    expect(fixture.componentInstance.allColumns().map((column) => column.id)).not.toContain('specimen');
  });
});
