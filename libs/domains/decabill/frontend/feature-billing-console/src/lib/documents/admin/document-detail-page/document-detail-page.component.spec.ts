import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import {
  AdminDocumentBuildingBlocksService,
  AdminDocumentSourcesService,
  AdminDocumentsFacade,
  AdminDocumentsService,
  DocumentSigningFacade,
  type AdminDocumentDetail,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade, AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import { PdfJsLoader } from '../../shared/pdfjs-loader';

import { DocumentDetailPageComponent } from './document-detail-page.component';

jest.mock('../../editor/markdown-token-editor/markdown-token-editor.component', () => {
  const { Component, EventEmitter, Input, Output } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-document-markdown-editor', standalone: true, template: '' })
  class DocumentMarkdownEditorComponent {
    @Input() markdown = '';
    @Input() disabled = false;
    @Input() roles: unknown[] = [];
    @Input() ariaLabel: string | null = null;
    @Output() markdownChange = new EventEmitter<string>();
    readonly insert = jest.fn();
  }

  return { DocumentMarkdownEditorComponent };
});

jest.mock('../../document-signing/paper-signature-capture/paper-signature-capture.component', () => {
  const { Component, EventEmitter, Input, Output } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-paper-signature-capture', standalone: true, template: '' })
  class PaperSignatureCaptureComponent {
    @Input() idPrefix = '';
    @Input() fields: unknown[] = [];
    @Input() disabled = false;
    @Output() captureChange = new EventEmitter<unknown>();
  }

  return { PaperSignatureCaptureComponent };
});

const detail = (patch: Partial<AdminDocumentDetail> = {}): AdminDocumentDetail =>
  ({
    id: 'd1',
    number: 'DOC-2026-00001',
    title: 'Agreement',
    language: 'en',
    status: 'draft',
    source: 'editor',
    templateId: null,
    templateVersionId: null,
    customerUserId: null,
    partyCounts: { signers: 1, signed: 0, cc: 0 },
    sentAt: null,
    expiresAt: null,
    completedAt: null,
    declinedAt: null,
    voidedAt: null,
    expiredAt: null,
    createdAt: 'x',
    updatedAt: 'x',
    definition: {
      roles: [{ key: 'client', label: 'Client' }],
      blocks: [{ id: 't1', type: 'text', markdown: 'Hello [[signature:client:f1]]' }],
    },
    frozenDefinition: null,
    message: null,
    reminderFirstDays: null,
    reminderIntervalDays: null,
    nextReminderAt: null,
    allowPaper: false,
    sharedWithCustomer: true,
    contentSha256: null,
    contentPageCount: null,
    hasContent: false,
    hasFinal: false,
    finalSha256: null,
    voidReason: null,
    deliveredAt: null,
    deliveredVia: null,
    createdByUserId: null,
    parties: [],
    fields: [],
    links: [],
    events: [],
    signatures: [],
    sendProblems: [],
    buildingBlocks: [],
    ...patch,
  }) as AdminDocumentDetail;
const party = {
  id: 'p1',
  roleKey: 'client',
  roleLabel: 'Client',
  kind: 'employee',
  action: 'sign',
  userId: 'me',
  name: 'Me',
  email: 'me@x.de',
  company: null,
  addressLines: null,
  signingOrder: 1,
  status: 'invited',
  invitedAt: 'x',
  lastRemindedAt: null,
  viewedAt: null,
  signedAt: null,
  declinedAt: null,
  declineReason: null,
  method: null,
  replacedByPartyId: null,
} as const;

jest.mock('../../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('DocumentDetailPageComponent', () => {
  let facade: Record<string, jest.Mock>;
  let service: Record<string, jest.Mock>;
  let signing: Record<string, unknown>;
  let selected: BehaviorSubject<AdminDocumentDetail | null>;
  let saving: BehaviorSubject<boolean>;
  let submitting: BehaviorSubject<boolean>;
  let deletedId: BehaviorSubject<string | null>;
  let lastAction: BehaviorSubject<string | null>;
  let mutationError: BehaviorSubject<string | null>;
  let notify: Record<string, jest.Mock>;

  function create(document: AdminDocumentDetail) {
    selected = new BehaviorSubject<AdminDocumentDetail | null>(document);
    saving = new BehaviorSubject(false);
    submitting = new BehaviorSubject(false);
    deletedId = new BehaviorSubject<string | null>(null);
    lastAction = new BehaviorSubject<string | null>('send');
    mutationError = new BehaviorSubject<string | null>(null);
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    facade = {
      getSelected$: jest.fn(() => selected),
      getLoadingDetail$: jest.fn(() => of(false)),
      getSaving$: jest.fn(() => saving),
      getActing$: jest.fn(() => of(false)),
      getError$: jest.fn(() => of(null)),
      getMutationError$: jest.fn(() => mutationError),
      getLastAction$: jest.fn(() => lastAction),
      getDeletedId$: jest.fn(() => deletedId),
      load: jest.fn(),
      update: jest.fn(),
      send: jest.fn(),
      void: jest.fn(),
      delete: jest.fn(),
      deliver: jest.fn(),
      resend: jest.fn(),
      replaceParty: jest.fn(),
      addLink: jest.fn(),
      removeLink: jest.fn(),
    };
    service = {
      preview: jest.fn(() => of({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(2)) })),
      downloadContent: jest.fn(() => of({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(2)) })),
      downloadFinal: jest.fn(() => of(new Blob())),
      spoolPdf: jest.fn(() => of({ id: 'j1' })),
    };
    signing = { submitting$: submitting, error$: of(null), uploadPaper: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'd1' })),
            snapshot: { paramMap: convertToParamMap({ id: 'd1' }) },
          },
        },
        { provide: AdminDocumentsFacade, useValue: facade },
        { provide: AdminDocumentsService, useValue: service },
        { provide: DocumentSigningFacade, useValue: signing },
        { provide: AuthenticationFacade, useValue: { user$: of({ id: 'me', email: 'me@x.de', role: 'admin' }) } },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])) } },
        {
          provide: AdminDocumentBuildingBlocksService,
          useValue: { list: jest.fn(() => of({ items: [], total: 0 })), get: jest.fn() },
        },
        { provide: AdminDocumentSourcesService, useValue: { upload: jest.fn(), download: jest.fn() } },
        { provide: PdfJsLoader, useValue: { open: jest.fn(() => new Promise(() => undefined)) } },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(DocumentDetailPageComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('loads the document and edits the draft content with the definition editor', () => {
    const { component, element } = create(detail());

    expect(facade['load']).toHaveBeenCalledWith('d1');
    expect(element.querySelector('[data-testid="doc-blocks-editor"]')).not.toBeNull();
    expect(component.draft()?.definition.languages).toEqual(['en']);
    expect(component.dirty()).toBe(false);
  });

  it('saves title, language, definition, parties and settings as one update', () => {
    const { component } = create(detail());

    component.patch({ title: 'Changed' });
    component.setLanguage('de');
    component.save();

    expect(facade['update']).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({
        title: 'Changed',
        language: 'de',
        definition: {
          roles: [{ key: 'client', label: 'Client' }],
          blocks: [{ id: 't1', type: 'text', markdown: 'Hello [[signature:client:f1]]' }],
        },
        parties: [],
        sharedWithCustomer: true,
      }),
    );

    saving.next(true);
    saving.next(false);
    expect(component.dirty()).toBe(false);
  });

  it('shows the send problems and only sends a clean, saved draft', () => {
    const { fixture, component, element } = create(detail({ sendProblems: ['Role client has no signer'] }));

    fixture.detectChanges();
    expect(element.querySelector('[data-testid="doc-detail-problems"]')?.textContent).toContain(
      'Role client has no signer',
    );
    expect(component.canSend()).toBe(false);

    selected.next(detail({ sendProblems: [], updatedAt: 'y' }));
    fixture.detectChanges();
    expect(component.canSend()).toBe(true);
    component.confirmSend();
    expect(facade['send']).toHaveBeenCalledWith('d1');

    component.patch({ title: 'Dirty' });
    expect(component.canSend()).toBe(false);
  });

  it('suggests the customer of a linked object as signer', () => {
    const { fixture, component, element } = create(detail({ customerUserId: 'c1' }));

    fixture.detectChanges();
    expect(element.querySelector('[data-testid="doc-detail-suggest-customer"]')).not.toBeNull();

    component.addSuggestedCustomer();
    expect(component.draft()?.parties).toEqual([
      expect.objectContaining({ kind: 'customer', userId: 'c1', action: 'sign', roleKey: 'client' }),
    ]);
    expect(component.suggestedCustomer()).toBeNull();
    expect(component.tab()).toBe('parties');
  });

  it('asks before leaving with unsaved changes', async () => {
    const { component } = create(detail());

    expect(component.canDeactivate()).toBe(true);
    component.patch({ title: 'Dirty' });

    const answer = component.canDeactivate() as Promise<boolean>;

    expect(component.leavePrompt.open()).toBe(true);
    component.leavePrompt.answer(false);
    await expect(answer).resolves.toBe(false);
  });

  it('runs void, resend, replace and paper upload of a document out for signature', () => {
    const { fixture, component, element } = create(
      detail({ status: 'in_progress', hasContent: true, parties: [party as never] }),
    );

    fixture.detectChanges();
    expect(service['downloadContent']).toHaveBeenCalledWith('d1');
    expect(element.querySelector('[data-testid="doc-detail-sign-hint"]')).not.toBeNull();
    expect(component.canDeactivate()).toBe(true);

    component.voidReason.set('Wrong');
    component.confirmVoid();
    expect(facade['void']).toHaveBeenCalledWith('d1', 'Wrong');

    component.resend(party as never);
    expect(facade['resend']).toHaveBeenCalledWith('d1', 'p1');

    component.openReplace(party as never);
    component.patchReplace({ kind: 'external', name: 'New', email: 'new@x.de' });
    component.submitReplace();
    expect(facade['replaceParty']).toHaveBeenCalledWith('d1', 'p1', {
      kind: 'external',
      name: 'New',
      email: 'new@x.de',
    });

    component.openPaper(party as never);
    const scan = new File(['x'], 'scan.pdf');

    component.paperCapture.set({ scan, signatureImage: 'data:image/png;base64,AA', initialsImage: null });
    component.submitPaper();
    expect(signing['uploadPaper']).toHaveBeenCalledWith(
      { kind: 'employee', documentId: 'd1' },
      expect.objectContaining({ scan, signatureImage: 'data:image/png;base64,AA' }),
      'p1',
    );

    submitting.next(true);
    submitting.next(false);
    expect(component.paperOpen()).toBe(false);
    expect(facade['load']).toHaveBeenCalledTimes(2);
  });

  it('opens the employee signing page', () => {
    const { component } = create(detail({ status: 'in_progress', parties: [party as never] }));
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.openSigning();
    expect(navigate).toHaveBeenCalledWith(['/administration/documents', 'd1', 'sign']);
  });

  it('delivers and prints completed documents', () => {
    const { fixture, component, element } = create(detail({ status: 'completed', hasFinal: true }));

    fixture.detectChanges();
    expect(element.querySelector('[data-testid="doc-detail-deliver-letter"]')).not.toBeNull();
    component.deliver('letter');
    expect(facade['deliver']).toHaveBeenCalledWith('d1', 'letter');
    component.print();
    expect(service['spoolPdf']).toHaveBeenCalledWith('d1', 'final');
    expect(notify['success']).toHaveBeenCalledWith('The printout is queued in the spooler.');
  });

  it('toasts actions finished while the page is open, not the stale last action of the store', () => {
    create(detail({ status: 'completed', hasFinal: true }));

    expect(notify['success']).not.toHaveBeenCalled();
    lastAction.next(null);
    lastAction.next('void');
    expect(notify['success']).toHaveBeenCalledTimes(1);
    expect(notify['success']).toHaveBeenCalledWith('The document was voided.');
  });

  it('toasts a failed save (the page error is for loads only)', () => {
    const { component } = create(detail());

    saving.next(true);
    mutationError.next('Conflict');
    saving.next(false);

    expect(notify['error']).toHaveBeenCalledWith('Conflict');
    expect(notify['success']).not.toHaveBeenCalledWith('Document saved.');
    expect(component.error()).toBeNull();
  });

  it('deletes a draft and returns to the list', () => {
    const { component } = create(detail());
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.confirmDelete();
    expect(facade['delete']).toHaveBeenCalledWith('d1');
    deletedId.next('d1');
    expect(navigate).toHaveBeenCalledWith(['/administration/documents']);
  });

  it('adds and removes links', () => {
    const { component } = create(detail());

    component.addLink({ linkType: 'offer', targetId: 'o1' });
    component.removeLink({ id: 'l1' } as never);

    expect(facade['addLink']).toHaveBeenCalledWith('d1', { linkType: 'offer', targetId: 'o1' });
    expect(facade['removeLink']).toHaveBeenCalledWith('d1', 'l1');
  });
});
