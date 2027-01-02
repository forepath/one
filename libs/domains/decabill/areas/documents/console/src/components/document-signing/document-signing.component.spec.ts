import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type DocumentSigningConfirmation, type DocumentSigningSession } from '@decabill/documents-api';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';

import { DocumentSigningService } from '../../services/document-signing.service';
import { DocumentsService } from '../../services/documents.service';
import { DocumentSigningFacade } from '../../state/document-signing/document-signing.facade';
import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';
import { SigningConfirmDialogComponent } from '../signing-confirm-dialog/signing-confirm-dialog.component';

import { DocumentSigningComponent } from './document-signing.component';

function session(overrides: Partial<DocumentSigningSession> = {}): DocumentSigningSession {
  return {
    documentId: 'd1',
    number: 'DOC-2026-00001',
    title: 'Service agreement',
    language: 'en',
    status: 'in_progress',
    expiresAt: '2030-01-01T00:00:00Z',
    allowPaper: true,
    message: 'Please sign',
    contentPageCount: 1,
    contentSha256: 'abc',
    party: {
      id: 'p1',
      roleKey: 'customer',
      name: 'Jane Doe',
      email: 'jane@example.com',
      kind: 'customer',
      status: 'invited',
      signedAt: null,
      method: null,
    },
    canSign: true,
    confirmation: 'step_up',
    consent: { text: 'I agree.', version: 'v1' },
    locationSuggestion: 'Berlin',
    fields: [
      {
        key: 'sig',
        type: 'signature',
        roleKey: 'customer',
        required: true,
        areas: [{ page: 1, x: 0.1, y: 0.8, w: 0.3, h: 0.06 }],
        value: null,
        own: true,
      },
      { key: 'name', type: 'name', roleKey: 'customer', required: true, areas: [], value: null, own: true },
      { key: 'agree', type: 'checkbox', roleKey: 'customer', required: true, areas: [], value: null, own: true },
      {
        key: 'other',
        type: 'signature',
        roleKey: 'provider',
        required: true,
        areas: [{ page: 1, x: 0.6, y: 0.8, w: 0.3, h: 0.06 }],
        value: null,
        own: false,
      },
    ],
    parties: [
      {
        id: 'p1',
        roleKey: 'customer',
        name: 'Jane Doe',
        kind: 'customer',
        status: 'invited',
        signingOrder: 1,
        signedAt: null,
      },
      {
        id: 'p2',
        roleKey: 'provider',
        name: 'Acme GmbH',
        kind: 'employee',
        status: 'signed',
        signingOrder: 0,
        signedAt: '2026-12-01T10:00:00Z',
      },
    ],
    ...overrides,
  };
}

describe('DocumentSigningComponent', () => {
  let facade: Record<string, unknown> & {
    open: jest.Mock;
    confirm: jest.Mock;
    sign: jest.Mock;
    decline: jest.Mock;
    requestCode: jest.Mock;
    uploadPaper: jest.Mock;
    clearConfirmation: jest.Mock;
    clearError: jest.Mock;
  };
  let session$: BehaviorSubject<DocumentSigningSession | null>;
  let confirmation$: BehaviorSubject<DocumentSigningConfirmation | null>;
  let codeSent$: BehaviorSubject<boolean>;

  function create(target = { kind: 'customer', documentId: 'd1' } as const) {
    const fixture = TestBed.createComponent(DocumentSigningComponent);

    fixture.componentRef.setInput('target', target);
    fixture.detectChanges();

    return fixture;
  }

  function confirmDialogOf(fixture: ComponentFixture<DocumentSigningComponent>): SigningConfirmDialogComponent {
    fixture.detectChanges();

    return fixture.debugElement.query(By.directive(SigningConfirmDialogComponent)).componentInstance;
  }

  beforeEach(() => {
    session$ = new BehaviorSubject<DocumentSigningSession | null>(session());
    confirmation$ = new BehaviorSubject<DocumentSigningConfirmation | null>(null);
    codeSent$ = new BehaviorSubject(false);
    facade = {
      session$,
      loading$: of(false),
      loadError$: of(null),
      requestingCode$: of(false),
      codeSent$,
      confirming$: of(false),
      confirmation$,
      secondFactorChallenge$: of(null),
      submitting$: of(false),
      outcome$: of(null),
      result$: of(null),
      error$: of(null),
      message$: of(null),
      open: jest.fn(),
      confirm: jest.fn(),
      sign: jest.fn(),
      decline: jest.fn(),
      requestCode: jest.fn(),
      uploadPaper: jest.fn(),
      clearConfirmation: jest.fn(),
      clearError: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [DocumentSigningComponent],
      providers: [
        { provide: LiveConnection, useValue: { watch: () => EMPTY } },
        { provide: DocumentSigningFacade, useValue: facade },
        {
          provide: DocumentSigningService,
          useValue: { getContent: jest.fn().mockReturnValue(of(new ArrayBuffer(4))) },
        },
        { provide: DocumentsService, useValue: { downloadFinal: jest.fn() } },
        {
          provide: PdfPagesFacade,
          useValue: {
            open: jest.fn().mockResolvedValue({
              numPages: 1,
              getPage: jest.fn().mockResolvedValue({
                getViewport: () => ({ width: 595, height: 842 }),
                render: () => ({ promise: Promise.resolve() }),
              }),
              destroy: jest.fn().mockResolvedValue(undefined),
            }),
          },
        },
      ],
    });
  });

  it('opens the session of its target and prefills location and names', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    expect(facade.open).toHaveBeenCalledWith({ kind: 'customer', documentId: 'd1' });
    expect(component.location()).toBe('Berlin');
    expect(component.textValues()['name']).toBe('Jane Doe');
    expect(component.ownFields().map((field) => field.key)).toEqual(['sig', 'name', 'agree']);
    expect(fixture.nativeElement.textContent).toContain('Service agreement');
    expect(fixture.nativeElement.textContent).toContain('Please sign');
  });

  it('tracks required fields and enables signing once filled and consented', () => {
    const component = create().componentInstance;

    expect(component.missingFields().map((field) => field.key)).toEqual(['sig', 'agree']);
    expect(component.canSubmitSign()).toBe(false);

    component.activateField(component.ownFields()[2]);
    expect(component.checkedValues()['agree']).toBe(true);

    component.activateField(component.ownFields()[0]);
    expect(component.fieldDialogOpen()).toBe(true);
    component.fieldDraftImage.set('data:image/png;base64,AA==');
    component.applyField();
    expect(component.signatureImage()).toBe('data:image/png;base64,AA==');
    expect(component.missingFields()).toEqual([]);
    expect(component.canSubmitSign()).toBe(false);

    component.consent.set(true);
    expect(component.canSubmitSign()).toBe(true);
  });

  it('asks for the confirmation first, then signs with the token', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    component.signatureImage.set('data:image/png;base64,AA==');
    component.checkedValues.set({ agree: true });
    component.consent.set(true);
    component.startSign();

    expect(component.confirmOpen()).toBe(true);
    expect(component.pendingAction()).toBe('sign');
    expect(facade.sign).not.toHaveBeenCalled();

    const dialog = confirmDialogOf(fixture);

    dialog.password.set('secret');
    dialog.submitConfirmation();
    expect(facade.confirm).toHaveBeenCalledWith({ kind: 'customer', documentId: 'd1' }, { currentPassword: 'secret' });

    confirmation$.next({ confirmationToken: 'tok', expiresAt: '2099-01-01T00:00:00Z', method: 'step_up' });
    fixture.detectChanges();

    expect(component.confirmOpen()).toBe(false);
    expect(facade.sign).toHaveBeenCalledWith(
      { kind: 'customer', documentId: 'd1' },
      expect.objectContaining({
        confirmationToken: 'tok',
        signatureImage: 'data:image/png;base64,AA==',
        location: 'Berlin',
        consent: true,
        fields: { name: 'Jane Doe', agree: true },
        timeZone: expect.any(String),
      }),
    );
  });

  it('external signers confirm with an emailed code (requested on opening)', () => {
    session$.next(session({ confirmation: 'email_code' }));

    const fixture = create({ kind: 'public', token: 't1' } as never);
    const component = fixture.componentInstance;

    component.signatureImage.set('data:image/png;base64,AA==');
    component.checkedValues.set({ agree: true });
    component.consent.set(true);
    component.startSign();

    expect(facade.requestCode).toHaveBeenCalledWith({ kind: 'public', token: 't1' });

    const dialog = confirmDialogOf(fixture);

    dialog.emailCode.set('ab12cd');
    dialog.submitConfirmation();
    expect(facade.confirm).toHaveBeenCalledWith({ kind: 'public', token: 't1' }, { code: 'AB12CD' });
  });

  it('declines with a reason (accounts need no confirmation)', () => {
    jest.useFakeTimers();

    const component = create().componentInstance;

    component.openDecline();
    component.submitDecline('Wrong terms');
    jest.runAllTimers();

    expect(facade.decline).toHaveBeenCalledWith({ kind: 'customer', documentId: 'd1' }, { reason: 'Wrong terms' });
    jest.useRealTimers();
  });

  it('uploads a paper signature with a usable confirmation', () => {
    jest.useFakeTimers();
    confirmation$.next({ confirmationToken: 'tok', expiresAt: '2099-01-01T00:00:00Z', method: 'step_up' });

    const component = create().componentInstance;
    const scan = new File([new Uint8Array([1])], 'scan.pdf', { type: 'application/pdf' });

    component.openPaper();
    component.paperCapture.set({ scan, signatureImage: 'data:image/png;base64,AA==', initialsImage: null });
    component.consent.set(true);
    component.submitPaper();
    jest.runAllTimers();

    expect(facade.uploadPaper).toHaveBeenCalledWith(
      { kind: 'customer', documentId: 'd1' },
      expect.objectContaining({ scan, confirmationToken: 'tok', consent: true, location: 'Berlin' }),
    );
    jest.useRealTimers();
  });

  it('shows the state of parties that cannot sign', () => {
    session$.next(
      session({
        canSign: false,
        party: { ...session().party, status: 'signed', signedAt: '2026-12-02T10:00:00Z' },
      }),
    );

    const fixture = create();

    expect(fixture.componentInstance.canSign()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="document-signing-not-actionable"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="document-signing-sign"]')).toBeNull();
  });

  it('keeps the input when the document has changed meanwhile', () => {
    const changes = new Subject();

    TestBed.overrideProvider(LiveConnection, { useValue: { watch: jest.fn(() => changes) } });
    facade['reload'] = jest.fn();

    const component = create().componentInstance;

    component.location.set('Berlin');
    changes.next(null);
    expect(facade['reload']).toHaveBeenCalledWith({ kind: 'customer', documentId: 'd1' }, true);

    session$.next(session());
    expect(component.location()).toBe('Berlin');
  });

  it('does not watch for external signers, who have no session', () => {
    const watch = jest.fn(() => new Subject());

    TestBed.overrideProvider(LiveConnection, { useValue: { watch } });
    create({ kind: 'public', token: 't' } as never);

    expect(watch).not.toHaveBeenCalled();
  });
});
