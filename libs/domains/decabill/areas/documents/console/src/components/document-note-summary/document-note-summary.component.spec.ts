import { TestBed } from '@angular/core/testing';

import { DocumentNoteSummaryComponent } from './document-note-summary.component';

describe('DocumentNoteSummaryComponent', () => {
  it('shows a note, and nothing without one', () => {
    const fixture = TestBed.createComponent(DocumentNoteSummaryComponent);

    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');

    fixture.componentRef.setInput('note', 'Thank you');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Thank you');
  });
});
