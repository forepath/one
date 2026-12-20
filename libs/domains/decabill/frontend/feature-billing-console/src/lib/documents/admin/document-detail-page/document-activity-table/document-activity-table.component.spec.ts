import { TestBed } from '@angular/core/testing';
import type {
  AdminDocumentEvent,
  AdminDocumentParty,
  AdminDocumentSignatureSummary,
} from '@forepath/decabill/frontend/data-access-billing-console';

import { DocumentActivityTableComponent } from './document-activity-table.component';

describe('DocumentActivityTableComponent', () => {
  const parties = [{ id: 'p1', userId: 'u1', name: 'Ann', email: 'ann@x.de' }] as AdminDocumentParty[];
  const events: AdminDocumentEvent[] = [
    {
      id: 'e1',
      type: 'created',
      partyId: null,
      actorUserId: 'admin',
      details: null,
      createdAt: '2026-12-18T09:00:00Z',
    },
    {
      id: 'e2',
      type: 'signed',
      partyId: 'p1',
      actorUserId: 'u1',
      details: { method: 'electronic', authMethod: 'email_code', signatureId: 's1' },
      createdAt: '2026-12-18T11:00:00Z',
    },
    {
      id: 'e3',
      type: 'code_failed',
      partyId: 'p1',
      actorUserId: null,
      details: { attempts: 2 },
      createdAt: '2026-12-18T10:00:00Z',
    },
  ];
  const signatures: AdminDocumentSignatureSummary[] = [
    {
      id: 's1',
      partyId: 'p1',
      signerName: 'Ann',
      method: 'electronic',
      authMethod: 'email_code',
      keyFingerprint: 'AB:CD',
      signedAt: '2026-12-18T11:00:00Z',
    },
  ];

  function create() {
    TestBed.configureTestingModule({});

    const fixture = TestBed.createComponent(DocumentActivityTableComponent);

    fixture.componentRef.setInput('events', events);
    fixture.componentRef.setInput('signatures', signatures);
    fixture.componentRef.setInput('parties', parties);
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('lists events newest first with party, actor, details and the signature key', () => {
    const { component, element } = create();
    const rows = component.rows();

    expect(rows.map((row) => row.id)).toEqual(['e2', 'e3', 'e1']);
    expect(rows[0]).toEqual(
      expect.objectContaining({
        event: 'Signed',
        party: 'Ann',
        actor: 'Ann',
        details: 'Electronic, Email code',
        fingerprint: 'AB:CD',
      }),
    );
    expect(rows[1]).toEqual(expect.objectContaining({ actor: 'System', details: 'Attempts: 2' }));
    expect(rows[2]).toEqual(expect.objectContaining({ actor: 'Employee', party: '' }));
    expect(element.querySelector('[data-testid="doc-activity-table"]')?.textContent).toContain('Signed');
  });

  it('filters events by the search', () => {
    const { component } = create();

    component.query.set('ab:cd');
    expect(component.filteredRows().map((row) => row.id)).toEqual(['e2']);
  });
});
