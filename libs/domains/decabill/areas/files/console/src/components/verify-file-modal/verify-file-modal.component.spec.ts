import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';
import { createTestFacade } from '../../testing/file-explorer-facade.testing';

import { VerifyFileModalComponent } from './verify-file-modal.component';

describe('VerifyFileModalComponent', () => {
  const file = new File([new Uint8Array([1])], 'a.pdf');
  const open = () => {
    const facade = createTestFacade();

    TestBed.configureTestingModule({ providers: [{ provide: FileExplorerFacade, useValue: facade }] });
    const fixture = TestBed.createComponent(VerifyFileModalComponent);

    fixture.detectChanges();
    fixture.componentInstance.show();
    fixture.detectChanges();
    const findField = (): FpcFormControlComponent =>
      fixture.debugElement.query(By.directive(FpcFormControlComponent)).componentInstance;
    const findSubmit = (): HTMLButtonElement =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter(
        ({ textContent }) => textContent?.trim() === 'Verify',
      )[0];
    const select = () => {
      findField().filesChange.emit({ 0: file, length: 1, item: () => file } as unknown as FileList);
      fixture.detectChanges();
    };

    return { facade, fixture, findField, findSubmit, select };
  };

  it('starts empty and sends the chosen file', () => {
    const { facade, findSubmit, select } = open();

    expect(facade.clearVerifyResult).toHaveBeenCalled();
    expect(findSubmit().disabled).toBe(true);
    select();
    findSubmit().click();
    expect(facade.verifyFile).toHaveBeenCalledWith(file);
  });

  it('shows the verdict with the registered file and empties the field', () => {
    const { facade, fixture, findField, findSubmit, select } = open();

    select();
    const field = findField();

    facade.verifyResult.set({
      verdict: 'authentic',
      match: {
        id: '1',
        shas: { short: 'abcdef1', long: 'abcdef1' },
        tenantId: 'acme',
        scope: 'invoices',
        storageKey: 'a',
        virtualPath: 'customer/invoices/a.pdf',
      },
    });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Authentic.');
    expect(document.body.textContent).toContain('customer/invoices/a.pdf');
    expect(findField()).not.toBe(field);
    expect(findSubmit().disabled).toBe(true);
  });

  it('shows why the file could not be checked', () => {
    const { facade, fixture } = open();

    facade.verifyError.set('offline');
    fixture.detectChanges();
    expect(document.body.textContent).toContain('offline');
  });
});
