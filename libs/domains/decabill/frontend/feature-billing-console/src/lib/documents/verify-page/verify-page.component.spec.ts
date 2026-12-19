import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import {
  DocumentVerificationFacade,
  type DocumentVerificationResult,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { createMockIdentityAuthEnvironment, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { BehaviorSubject, of } from 'rxjs';

import { DocumentVerifyPageComponent, signatureKindLabel, verdictVariant } from './verify-page.component';

describe('DocumentVerifyPageComponent', () => {
  let facade: Record<string, unknown> & { verifyFile: jest.Mock; lookup: jest.Mock; reset: jest.Mock };
  let fileResult$: BehaviorSubject<DocumentVerificationResult | null>;

  function create(query: Record<string, string> = {}) {
    TestBed.configureTestingModule({
      imports: [DocumentVerifyPageComponent],
      providers: [
        { provide: DocumentVerificationFacade, useValue: facade },
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: createMockIdentityAuthEnvironment() },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });

    const fixture = TestBed.createComponent(DocumentVerifyPageComponent);

    fixture.detectChanges();
    // The tab group activates its tab in an effect; the active tab then renders its panel (form and outcome).
    TestBed.tick();
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    fileResult$ = new BehaviorSubject<DocumentVerificationResult | null>(null);
    facade = {
      verifying$: of(false),
      fileResult$,
      fileName$: of('contract.pdf'),
      lookupResult$: of(null),
      error$: of(null),
      verifyFile: jest.fn(),
      lookup: jest.fn(),
      reset: jest.fn(),
    };
  });

  it('looks up the Document ID of the QR code link', () => {
    const fixture = create({ documentId: 'ABC1234' });

    expect(facade.reset).toHaveBeenCalled();
    expect(fixture.componentInstance.mode()).toBe('id');
    expect(facade.lookup).toHaveBeenCalledWith('ABC1234');
  });

  it('ignores malformed IDs until corrected', () => {
    const component = create({ documentId: 'x' }).componentInstance;

    expect(facade.lookup).not.toHaveBeenCalled();
    component.documentId.set('XYZ9876');
    component.lookup();
    expect(facade.lookup).toHaveBeenCalledWith('XYZ9876');
  });

  it('verifies a selected file and shows the verdict with signatures', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    const file = new File([new Uint8Array([1])], 'contract.pdf', { type: 'application/pdf' });

    component.onFileSelected({ target: { files: [file] } } as unknown as Event);
    component.verifyFile();
    expect(facade.verifyFile).toHaveBeenCalledWith(file);

    fileResult$.next({
      verdict: 'authentic',
      documentId: 'ABC1234',
      registeredAt: '2026-12-01T10:00:00Z',
      contentSha256: 'ff',
      signatures: [{ valid: true, kind: 'signer', signerName: 'Jane Doe', signingTime: '2026-12-01T10:00:00Z' }],
    });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('ABC1234');
    expect(text).toContain('Jane Doe');
    expect(fixture.nativeElement.querySelectorAll('[data-testid="verify-signature"]').length).toBe(1);
  });

  it('maps verdicts and signature kinds', () => {
    expect(verdictVariant('authentic')).toBe('success');
    expect(verdictVariant('unknown')).toBe('warning');
    expect(verdictVariant('modified')).toBe('danger');
    expect(signatureKindLabel({ valid: true, kind: 'platform_seal' })).toBe('Seal');
    expect(signatureKindLabel({ valid: false })).toBe('Other signature');
  });
});
