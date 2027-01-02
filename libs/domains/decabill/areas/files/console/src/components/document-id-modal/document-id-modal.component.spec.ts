import { TestBed } from '@angular/core/testing';
import { NgModel } from '@angular/forms';
import { By } from '@angular/platform-browser';

import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';
import { createTestFacade } from '../../testing/file-explorer-facade.testing';

import { DocumentIdModalComponent } from './document-id-modal.component';

describe('DocumentIdModalComponent', () => {
  const open = () => {
    const facade = createTestFacade();

    TestBed.configureTestingModule({ providers: [{ provide: FileExplorerFacade, useValue: facade }] });
    const fixture = TestBed.createComponent(DocumentIdModalComponent);

    fixture.detectChanges();
    fixture.componentInstance.show();
    fixture.detectChanges();

    const type = (text: string) => {
      fixture.debugElement.query(By.directive(NgModel)).injector.get(NgModel).viewToModelUpdate(text);
      fixture.detectChanges();
    };
    const findSubmit = (): HTMLButtonElement =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter(
        ({ textContent }) => textContent?.trim() === 'Download',
      )[0];

    return { facade, fixture, type, findSubmit };
  };

  it('downloads the file of a valid document id', () => {
    const { facade, type, findSubmit } = open();

    type('abc');
    expect(findSubmit().disabled).toBe(true);
    type(' abcdef1 ');
    findSubmit().click();
    expect(facade.downloadByDocumentId).toHaveBeenCalledWith('abcdef1');
  });

  it('forgets the last result when something is typed', () => {
    const { facade, type } = open();

    facade.clearDocumentIdLookup.mockClear();
    type('a');
    expect(facade.clearDocumentIdLookup).toHaveBeenCalledTimes(1);
  });

  it('shows whether it worked', () => {
    const { facade, fixture } = open();

    facade.lookupError.set('No file found');
    facade.isLookupSuccessful.set(true);
    fixture.detectChanges();
    expect(document.body.textContent).toContain('No file found');
    expect(document.body.textContent).toContain('Download started.');
  });
});
