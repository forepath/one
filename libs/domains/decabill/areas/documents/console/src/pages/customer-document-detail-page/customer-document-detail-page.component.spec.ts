import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { type CustomerDocumentDetail } from '@decabill/documents-api';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';

import { DocumentSigningComponent } from '../../components/document-signing/document-signing.component';
import { DocumentsService } from '../../services/documents.service';
import { DocumentsFacade } from '../../state/documents/documents.facade';

import { CustomerDocumentDetailPageComponent } from './customer-document-detail-page.component';

@Component({ selector: 'framework-document-signing', template: '<span>signing</span>' })
class SigningStubComponent {
  readonly target = input<unknown>(null);
  readonly embedded = input<unknown>(false);
}

function detail(overrides: Partial<CustomerDocumentDetail> = {}): CustomerDocumentDetail {
  return {
    id: 'd1',
    number: 'DOC-2026-00001',
    title: 'NDA',
    language: 'en',
    status: 'completed',
    sentAt: null,
    expiresAt: null,
    completedAt: '2026-12-02T10:00:00Z',
    hasFinal: true,
    myParty: { id: 'p1', roleKey: null, action: 'cc', status: 'pending', canSign: false },
    message: null,
    allowPaper: false,
    contentPageCount: 1,
    hasContent: true,
    parties: [
      {
        id: 'p2',
        roleKey: 'provider',
        roleLabel: 'Provider',
        kind: 'employee',
        action: 'sign',
        name: 'Acme',
        company: null,
        status: 'signed',
        signedAt: '2026-12-01T10:00:00Z',
      },
    ],
    ...overrides,
  };
}

describe('CustomerDocumentDetailPageComponent', () => {
  beforeEach(() => {
    TestBed.overrideComponent(CustomerDocumentDetailPageComponent, {
      remove: { imports: [DocumentSigningComponent] },
      add: { imports: [SigningStubComponent] },
    });
  });

  let detail$: BehaviorSubject<CustomerDocumentDetail | null>;
  let facade: Record<string, unknown> & { loadDetail: jest.Mock; clearDetail: jest.Mock };

  beforeEach(() => {
    detail$ = new BehaviorSubject<CustomerDocumentDetail | null>(detail());
    facade = {
      detail$,
      detailLoading$: of(false),
      detailError$: of(null),
      loadDetail: jest.fn(),
      clearDetail: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [CustomerDocumentDetailPageComponent],
      providers: [
        { provide: LiveConnection, useValue: { watch: () => EMPTY } },
        provideRouter([]),
        { provide: DocumentsFacade, useValue: facade },
        { provide: DocumentsService, useValue: { downloadContent: jest.fn(), downloadFinal: jest.fn() } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'd1' })) } },
      ],
    });
  });

  it('loads the document; copy recipients read parties and downloads', () => {
    const fixture = TestBed.createComponent(CustomerDocumentDetailPageComponent);

    fixture.detectChanges();
    expect(facade.loadDetail).toHaveBeenCalledWith('d1');
    expect(fixture.componentInstance.signingTarget()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="customer-document-readonly"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="customer-document-download-final"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="customer-document-parties"]')).toBeTruthy();
    expect(fixture.componentInstance.detailItems().map((item) => item.key)).toEqual([
      'number',
      'status',
      'sent',
      'completed',
      'message',
    ]);
  });

  it('signers get the signing component with a stable target', () => {
    detail$.next(
      detail({
        status: 'in_progress',
        myParty: { id: 'p1', roleKey: 'customer', action: 'sign', status: 'invited', canSign: true },
      }),
    );

    const fixture = TestBed.createComponent(CustomerDocumentDetailPageComponent);

    fixture.detectChanges();

    const target = fixture.componentInstance.signingTarget();

    expect(target).toEqual({ kind: 'customer', documentId: 'd1' });
    detail$.next(
      detail({
        status: 'completed',
        myParty: { id: 'p1', roleKey: 'customer', action: 'sign', status: 'signed', canSign: false },
      }),
    );
    expect(fixture.componentInstance.signingTarget()).toBe(target);
    expect(fixture.nativeElement.textContent).toContain('signing');
  });

  it('clears the detail when leaving and navigates back', () => {
    const fixture = TestBed.createComponent(CustomerDocumentDetailPageComponent);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture.detectChanges();
    fixture.componentInstance.back();
    expect(navigate).toHaveBeenCalledWith(['/documents']);
    fixture.destroy();
    expect(facade.clearDetail).toHaveBeenCalled();
  });

  it('loads the document again when it has changed', () => {
    const changes = new Subject();

    TestBed.overrideProvider(LiveConnection, { useValue: { watch: jest.fn(() => changes) } });
    TestBed.createComponent(CustomerDocumentDetailPageComponent).detectChanges();
    facade.loadDetail.mockClear();
    changes.next(null);

    expect(facade.loadDetail).toHaveBeenCalledWith('d1');
  });
});
