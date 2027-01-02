import { TestBed } from '@angular/core/testing';

import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';

import { DocumentPreviewPaneComponent } from './document-preview-pane.component';

describe('DocumentPreviewPaneComponent', () => {
  function create(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({
      providers: [{ provide: PdfPagesFacade, useValue: { open: jest.fn(() => new Promise(() => undefined)) } }],
    });

    const fixture = TestBed.createComponent(DocumentPreviewPaneComponent);

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();

    return fixture;
  }

  it('says when there is no preview yet', () => {
    expect(create({}).nativeElement.textContent).toContain('No preview yet.');
  });

  it('shows the error instead', () => {
    const text = create({ error: 'Unknown variable' }).nativeElement.textContent;

    expect(text).toContain('Unknown variable');
    expect(text).not.toContain('No preview yet.');
  });

  it('marks an outdated preview and refreshes it', () => {
    const fixture = create({ pdf: new ArrayBuffer(1), stale: true });
    const refreshed = jest.fn();

    fixture.componentInstance.refresh.subscribe(refreshed);
    expect(fixture.nativeElement.querySelector('.doc-preview__pages--stale')).not.toBeNull();
    (fixture.nativeElement.querySelector('[data-testid="doc-preview-refresh"] button') as HTMLButtonElement).click();
    expect(refreshed).toHaveBeenCalled();
  });
});
