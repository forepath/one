import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { createMockIdentityAuthEnvironment, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';

import { VERIFY_MAX_BYTES } from '../../constants/document-verification.constants';
import { DocumentVerificationFacade } from '../../state/document-verification/document-verification.facade';
import { createTestVerificationFacade } from '../../testing/document-verification.testing';

import { VerifyPageComponent } from './verify-page.component';

describe('VerifyPageComponent', () => {
  const create = (query: Record<string, string> = {}) => {
    const facade = createTestVerificationFacade();

    TestBed.configureTestingModule({
      providers: [
        { provide: DocumentVerificationFacade, useValue: facade },
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: createMockIdentityAuthEnvironment() },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    const fixture = TestBed.createComponent(VerifyPageComponent);
    const element = fixture.nativeElement as HTMLElement;
    // The tab group opens its tab in an effect, and only then the tab shows its form.
    const update = () => {
      fixture.detectChanges();
      TestBed.tick();
      fixture.detectChanges();
    };

    update();

    return {
      facade,
      element,
      update,
      submit: () => element.querySelector('form')?.dispatchEvent(new Event('submit')),
      select: (file: File) => {
        const input = element.querySelector<HTMLInputElement>('#verifyFile');

        Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input?.dispatchEvent(new Event('change'));
        update();
      },
    };
  };

  it('checks the document id of a link at once', () => {
    const { facade, element } = create({ documentId: 'ABC1234' });

    expect(facade.reset).toHaveBeenCalled();
    expect(facade.lookup).toHaveBeenCalledWith('ABC1234');
    expect(element.querySelector('#verifyDocumentId')).not.toBeNull();
  });

  it('waits until a wrong document id is corrected', () => {
    const { facade, element, update, submit } = create({ documentId: 'x' });
    const input = element.querySelector<HTMLInputElement>('#verifyDocumentId');

    submit();
    expect(facade.lookup).not.toHaveBeenCalled();

    if (!input) throw new Error('No field for the document id');

    input.value = 'XYZ9876';
    input.dispatchEvent(new Event('input'));
    update();
    submit();
    expect(facade.lookup).toHaveBeenCalledWith('XYZ9876');
  });

  it('checks the chosen file', () => {
    const { facade, select, submit } = create();
    const file = new File([new Uint8Array([1])], 'contract.pdf', { type: 'application/pdf' });

    submit();
    expect(facade.verifyFile).not.toHaveBeenCalled();
    select(file);
    submit();
    expect(facade.verifyFile).toHaveBeenCalledWith(file);
  });

  it('refuses a file that is too large', () => {
    const { facade, element, select, submit } = create();
    const file = new File([], 'contract.pdf');

    Object.defineProperty(file, 'size', { value: VERIFY_MAX_BYTES + 1 });
    select(file);
    submit();
    expect(element.textContent).toContain('The file is too large to verify.');
    expect(facade.verifyFile).not.toHaveBeenCalled();
  });
});
