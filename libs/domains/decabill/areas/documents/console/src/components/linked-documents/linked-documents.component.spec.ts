import { signal, type WritableSignal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { EMPTY, of, Subject, throwError } from 'rxjs';

import { AdminLinkedDocumentsService } from '../../services/admin-linked-documents.service';

import { LinkedDocumentsComponent } from './linked-documents.component';

jest.mock('../document-create-modal/document-create-modal.component', () => {
  const { Component, input, model, output } = jest.requireActual('@angular/core');

  @Component({
    selector: 'framework-document-create-modal',
    standalone: true,
    template: '',
  })
  class DocumentCreateModalComponent {
    readonly open = model(false);
    readonly linkType = input(null);
    readonly targetId = input(null);
    readonly templateId = input(null);
    closed = output();
    created = output();
  }

  return { DocumentCreateModalComponent };
});

describe('LinkedDocumentsComponent', () => {
  let service: { list: jest.Mock };
  let router: { navigate: jest.Mock };

  function create(hostModalOpen: WritableSignal<boolean> | null = null) {
    TestBed.configureTestingModule({
      imports: [LinkedDocumentsComponent],
      providers: [
        { provide: LiveConnection, useValue: { watch: () => EMPTY } },
        { provide: AdminLinkedDocumentsService, useValue: service },
        { provide: Router, useValue: router },
      ],
    });

    const fixture = TestBed.createComponent(LinkedDocumentsComponent);

    fixture.componentRef.setInput('linkType', 'offer');
    fixture.componentRef.setInput('targetId', 'o1');
    fixture.componentRef.setInput('hostModalOpen', hostModalOpen);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    router = { navigate: jest.fn().mockResolvedValue(true) };
    service = {
      list: jest.fn().mockReturnValue(
        of({
          items: [
            {
              id: 'd1',
              number: 'DOC-2026-00001',
              title: 'NDA',
              language: 'en',
              status: 'in_progress',
              partyCounts: { signers: 2, signed: 1, cc: 0 },
              sentAt: null,
              expiresAt: null,
              completedAt: null,
              createdAt: '2026-12-01T10:00:00Z',
              updatedAt: '2026-12-01T10:00:00Z',
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
        }),
      ),
    };
  });

  it('lists the documents of the target', () => {
    const component = create().componentInstance;

    expect(service.list).toHaveBeenCalledWith('offer', 'o1', expect.objectContaining({ offset: 0 }));
    expect(component.items().map((item) => item.number)).toEqual(['DOC-2026-00001']);
    expect(component.total()).toBe(1);
  });

  it('opens the create dialog in place and opens rows', fakeAsync(() => {
    const fixture = create();
    const component = fixture.componentInstance;

    component.create();
    tick();
    expect(component.createOpen()).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
    component.open(component.items()[0]);
    expect(router.navigate).toHaveBeenCalledWith(['/administration/documents', 'd1']);
  }));

  it('swaps the host dialog for the create dialog and brings it back on cancel', fakeAsync(() => {
    const host = signal(true);
    const component = create(host).componentInstance;

    component.create();
    expect(host()).toBe(false);
    tick(150);
    expect(component.createOpen()).toBe(true);

    component.createOpen.set(false);
    component.onCreateClosed();
    tick();
    expect(host()).toBe(true);
  }));

  it('keeps the host dialog closed after a document was created', fakeAsync(() => {
    const host = signal(true);
    const component = create(host).componentInstance;

    component.create();
    tick(150);
    component.onCreated();
    component.onCreateClosed();
    tick();
    expect(host()).toBe(false);
  }));

  it('shows load errors', () => {
    service.list.mockReturnValue(throwError(() => ({ error: { message: 'Forbidden resource' } })));

    expect(create().componentInstance.error()).toBe('Forbidden resource');
  });

  it('loads again when a document has changed', () => {
    const changes = new Subject();

    TestBed.overrideProvider(LiveConnection, { useValue: { watch: jest.fn(() => changes) } });
    const component = create().componentInstance;

    service.list.mockClear();
    changes.next(null);

    expect(service.list).toHaveBeenCalledWith('offer', 'o1', expect.objectContaining({ offset: 0 }));
    expect(component.total()).toBe(1);
  });
});
