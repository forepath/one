import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { type CustomerDocumentListItem } from '@decabill/documents-api';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { EMPTY, of, Subject } from 'rxjs';

import { DocumentsService } from '../../services/documents.service';
import { DocumentsFacade } from '../../state/documents/documents.facade';
import { customerDocumentState } from '../../utils/customer-documents-page.utils';

import { CustomerDocumentsPageComponent } from './customer-documents-page.component';

function item(overrides: Partial<CustomerDocumentListItem> = {}): CustomerDocumentListItem {
  return {
    id: 'd1',
    number: 'DOC-2026-00001',
    title: 'NDA',
    language: 'en',
    status: 'in_progress',
    sentAt: '2026-12-01T10:00:00Z',
    expiresAt: '2026-12-31T10:00:00Z',
    completedAt: null,
    hasFinal: false,
    myParty: { id: 'p1', roleKey: 'customer', action: 'sign', status: 'invited', canSign: true },
    ...overrides,
  };
}

describe('CustomerDocumentsPageComponent', () => {
  let facade: Record<string, unknown> & { loadToSign: jest.Mock; load: jest.Mock };
  let router: { navigate: jest.Mock };
  let service: { downloadFinal: jest.Mock };

  beforeEach(() => {
    facade = {
      toSign$: of([item()]),
      toSignLoading$: of(false),
      toSignError$: of(null),
      items$: of([item(), item({ id: 'd2', status: 'completed', hasFinal: true, myParty: null })]),
      total$: of(2),
      loading$: of(false),
      error$: of(null),
      loadToSign: jest.fn(),
      load: jest.fn(),
    };
    router = { navigate: jest.fn().mockResolvedValue(true) };
    service = { downloadFinal: jest.fn().mockReturnValue(of(new Blob())) };

    TestBed.configureTestingModule({
      imports: [CustomerDocumentsPageComponent],
      providers: [
        { provide: LiveConnection, useValue: { watch: () => EMPTY } },
        { provide: DocumentsFacade, useValue: facade },
        { provide: DocumentsService, useValue: service },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      ],
    });
  });

  it('loads the documents to sign and opens a row', () => {
    const fixture = TestBed.createComponent(CustomerDocumentsPageComponent);

    fixture.detectChanges();
    expect(facade.loadToSign).toHaveBeenCalled();
    expect(fixture.componentInstance.activeTab()).toBe('to-sign');

    fixture.componentInstance.open(item());
    expect(router.navigate).toHaveBeenCalledWith(['/documents', 'd1']);
  });

  it('shows the own task first in the state column', () => {
    expect(customerDocumentState(item()).tone).toBe('warning');
    expect(customerDocumentState(item({ status: 'completed', myParty: null })).label).toBe('Completed');
  });

  it('offers the signed PDF for completed documents', () => {
    const fixture = TestBed.createComponent(CustomerDocumentsPageComponent);
    const component = fixture.componentInstance;

    expect(component.rowMenu(item()).map((entry) => entry.id)).toEqual(['open']);
    expect(component.rowMenu(item({ hasFinal: true })).map((entry) => entry.id)).toEqual(['open', 'final']);

    global.URL.createObjectURL = jest.fn().mockReturnValue('blob:x');
    global.URL.revokeObjectURL = jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    component.onRowAction(item({ hasFinal: true }), 'final');
    expect(service.downloadFinal).toHaveBeenCalledWith('d1');
  });

  it('switches to all documents', () => {
    const fixture = TestBed.createComponent(CustomerDocumentsPageComponent);

    fixture.detectChanges();
    fixture.componentInstance.onTabChange('all');
    fixture.detectChanges();
    expect(fixture.componentInstance.activeTab()).toBe('all');
    expect(facade.load).toHaveBeenCalledWith(expect.objectContaining({ offset: 0 }));
  });

  it('reloads what it shows when a document has changed', () => {
    const changes = new Subject();

    TestBed.overrideProvider(LiveConnection, { useValue: { watch: jest.fn(() => changes) } });
    const component = TestBed.createComponent(CustomerDocumentsPageComponent).componentInstance;

    changes.next(null);
    expect(facade.loadToSign).toHaveBeenCalledWith(true);
    expect(facade.load).not.toHaveBeenCalled();

    component.activeTab.set('all');
    changes.next(null);
    expect(facade.load).toHaveBeenCalledWith(expect.objectContaining({ offset: 0 }), true);
  });
});
