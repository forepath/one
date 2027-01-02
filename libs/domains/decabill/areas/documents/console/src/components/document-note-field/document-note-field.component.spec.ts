import { TestBed } from '@angular/core/testing';

import { DocumentNoteFieldComponent } from './document-note-field.component';

describe('DocumentNoteFieldComponent', () => {
  it('hands over what was written', () => {
    const fixture = TestBed.createComponent(DocumentNoteFieldComponent);
    const written = jest.fn();

    fixture.componentInstance.value.subscribe(written);
    fixture.detectChanges();
    fixture.componentInstance.value.set('Thank you');
    expect(written).toHaveBeenCalledWith('Thank you');
    expect(fixture.componentInstance.value()).toBe('Thank you');
    expect(fixture.nativeElement.textContent).toContain('Note (optional)');
  });
});
