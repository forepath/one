import { TestBed } from '@angular/core/testing';

import { SigningPaperDialogComponent } from './signing-paper-dialog.component';

describe('SigningPaperDialogComponent', () => {
  it('offers the download and the upload when they are possible', () => {
    const fixture = TestBed.createComponent(SigningPaperDialogComponent);
    const happened: string[] = [];

    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('consent', false);
    fixture.componentRef.setInput('capture', null);
    fixture.componentRef.setInput('fields', []);
    fixture.componentRef.setInput('hasContent', true);
    fixture.detectChanges();
    fixture.componentInstance.download.subscribe(() => happened.push('download'));
    fixture.componentInstance.submitted.subscribe(() => happened.push('submitted'));
    const buttonOf = (name: string) =>
      document.body.querySelector<HTMLButtonElement>(`[data-testid="document-signing-paper-${name}"] button`);

    buttonOf('download')?.click();
    expect(buttonOf('submit')?.disabled).toBe(true);

    fixture.componentRef.setInput('canSubmit', true);
    fixture.detectChanges();
    buttonOf('submit')?.click();
    expect(happened).toEqual(['download', 'submitted']);
  });
});
