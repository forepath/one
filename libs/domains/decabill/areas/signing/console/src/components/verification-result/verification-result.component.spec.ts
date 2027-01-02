import { TestBed } from '@angular/core/testing';

import { DocumentVerificationFacade } from '../../state/document-verification/document-verification.facade';
import { createTestVerificationFacade } from '../../testing/document-verification.testing';

import { VerificationResultComponent } from './verification-result.component';

describe('VerificationResultComponent', () => {
  const create = () => {
    const facade = createTestVerificationFacade();

    TestBed.configureTestingModule({ providers: [{ provide: DocumentVerificationFacade, useValue: facade }] });
    const fixture = TestBed.createComponent(VerificationResultComponent);

    fixture.detectChanges();

    return { facade, fixture, element: fixture.nativeElement as HTMLElement };
  };

  it('shows nothing before the first check', () => {
    expect(create().element.textContent?.trim()).toBe('');
  });

  it('shows the verdict of a file with its signatures', () => {
    const { facade, fixture, element } = create();

    facade.fileName.set('contract.pdf');
    facade.fileResult.set({
      verdict: 'authentic',
      documentId: 'ABC1234',
      registeredAt: '2026-12-01T10:00:00Z',
      contentSha256: 'ff',
      signatures: [
        { valid: true, kind: 'signer', signerName: 'Jane Doe', reason: 'Approval', location: 'Berlin' },
        { valid: false },
      ],
    });
    fixture.detectChanges();

    for (const text of ['contract.pdf', 'ABC1234', 'Jane Doe', '(Approval)', 'Berlin', 'Valid', 'Invalid']) {
      expect(element.textContent).toContain(text);
    }

    expect(element.querySelectorAll('[data-testid="verify-signature"]')).toHaveLength(2);
  });

  it('says that a file has no signatures', () => {
    const { facade, fixture, element } = create();

    facade.fileResult.set({ verdict: 'unknown', signatures: [] });
    fixture.detectChanges();
    expect(element.textContent).toContain('The file contains no signatures.');
  });

  it('shows whether a document id is known', () => {
    const { facade, fixture, element } = create();

    facade.lookupResult.set({ found: true, documentId: 'ABC1234' });
    fixture.detectChanges();
    expect(element.textContent).toContain('upload the file');

    facade.lookupResult.set({ found: false });
    fixture.detectChanges();
    expect(element.textContent).toContain('No document with this ID is registered here.');
  });

  it('shows what went wrong', () => {
    const { facade, fixture, element } = create();

    facade.error.set('Too many requests');
    fixture.detectChanges();
    expect(element.textContent).toContain('Too many requests');
  });
});
