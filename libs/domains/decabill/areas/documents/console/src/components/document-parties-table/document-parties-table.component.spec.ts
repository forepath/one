import { TestBed } from '@angular/core/testing';
import type { AdminDocumentParty } from '@decabill/documents-api';
import { AuthService } from '@forepath/identity/frontend';
import { of } from 'rxjs';

import type { DocumentPartyDraft } from '../../types/document-drafts.types';
import { type DocumentPartyRow } from '../../types/document-rows.types';

import { DocumentPartiesTableComponent } from './document-parties-table.component';

const draft: DocumentPartyDraft = {
  kind: 'customer',
  action: 'sign',
  roleKey: 'client',
  userId: 'u1',
  name: 'Ann',
  email: 'ann@x.de',
  company: 'ACME',
  address: '',
  signingOrder: 1,
};
const party = (patch: Partial<AdminDocumentParty>): AdminDocumentParty =>
  ({
    id: 'p1',
    roleKey: 'client',
    roleLabel: 'Client',
    kind: 'external',
    action: 'sign',
    userId: null,
    name: 'Ann',
    email: 'ann@x.de',
    company: null,
    addressLines: null,
    signingOrder: 1,
    status: 'invited',
    invitedAt: '2026-12-18T10:00:00Z',
    lastRemindedAt: null,
    viewedAt: null,
    signedAt: null,
    declinedAt: null,
    declineReason: null,
    method: null,
    replacedByPartyId: null,
    ...patch,
  }) as AdminDocumentParty;

describe('DocumentPartiesTableComponent', () => {
  function create(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { listUsers: jest.fn(() => of([])) } }],
    });

    const fixture = TestBed.createComponent(DocumentPartiesTableComponent);
    const emitted: DocumentPartyDraft[][] = [];

    fixture.componentRef.setInput('roles', [
      { key: 'client', label: 'Client' },
      { key: 'provider', label: 'Provider' },
    ]);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.componentInstance.partiesChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();

    return { fixture, emitted, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('renders draft parties as table rows with role, company and the add button', () => {
    const { element, component } = create({ editable: true, drafts: [draft] });

    expect(element.querySelector('[data-testid="doc-parties-table"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="doc-party-add"]')).not.toBeNull();
    expect(element.textContent).toContain('Ann');
    expect(element.textContent).toContain('ACME');
    expect(component.rows()[0].roleLabel).toBe('Client');
    expect(component.columns().map((column) => column.id)).not.toContain('status');
  });

  it('adds a party from the dialog on the next free role', () => {
    const { component, emitted } = create({ editable: true, drafts: [draft] });

    component.openForm(null);
    expect(component.form()).toEqual(expect.objectContaining({ roleKey: 'provider', action: 'sign' }));
    expect(component.formValid()).toBe(false);

    component.setKind('external');
    component.patchForm({ name: 'Bob', email: 'bob@x.de', address: 'Main St 1' });
    component.setOrder('99');
    component.submitForm();

    expect(emitted[0]).toHaveLength(2);
    expect(emitted[0][1]).toEqual(
      expect.objectContaining({
        kind: 'external',
        name: 'Bob',
        roleKey: 'provider',
        address: 'Main St 1',
        signingOrder: 20,
      }),
    );
    expect(component.formOpen()).toBe(false);
  });

  it('edits and removes draft parties from the row menu', () => {
    const { component, emitted } = create({ editable: true, drafts: [draft] });
    const row = component.rows()[0];

    expect(component.rowMenu(row).map((item) => item.id)).toEqual(['edit', 'remove']);

    component.onRowAction(row, 'edit');
    expect(component.editIndex()).toBe(0);
    component.setAction('cc');
    component.submitForm();
    expect(emitted[0]).toEqual([expect.objectContaining({ action: 'cc', roleKey: null, userId: 'u1' })]);

    component.onRowAction(row, 'remove');
    expect(emitted[1]).toEqual([]);
  });

  it('keeps the account email when an account is picked', () => {
    const { component } = create({ editable: true, drafts: [] });

    component.openForm(null);
    component.setUser({ id: 'u9', email: 'u9@x.de' } as never);
    expect(component.form()).toEqual(expect.objectContaining({ userId: 'u9', email: 'u9@x.de' }));
  });

  it('shows the signing progress of sent parties and offers the allowed actions', () => {
    const { component, fixture, element } = create({
      documentStatus: 'in_progress',
      parties: [
        party({}),
        party({ id: 'p2', name: 'Cid', status: 'signed', signedAt: '2026-12-18T11:00:00Z', method: 'paper' }),
        party({ id: 'p3', name: 'Dan', status: 'pending', invitedAt: null }),
      ],
    });
    const resent: string[] = [];
    const papers: string[] = [];
    const replaced: string[] = [];

    fixture.componentInstance.resend.subscribe((value) => resent.push(value.id));
    fixture.componentInstance.paper.subscribe((value) => papers.push(value.id));
    fixture.componentInstance.replace.subscribe((value) => replaced.push(value.id));

    expect(element.querySelector('[data-testid="doc-party-add"]')).toBeNull();
    expect(element.querySelectorAll('[data-testid="doc-party-status"]')).toHaveLength(3);
    expect(element.textContent).toContain('On paper');

    const rowOf = (id: string) => component.rows().find((row) => row.id === id) as DocumentPartyRow;
    const [invited, signed, pending] = ['p1', 'p2', 'p3'].map(rowOf);

    expect(component.rowMenu(invited).map((item) => item.id)).toEqual(['resend', 'paper', 'replace']);
    expect(component.rowMenu(signed)).toEqual([]);
    expect(component.rowMenu(pending).map((item) => item.id)).toEqual(['replace']);
    expect(component.timeline(invited.party as AdminDocumentParty)[0]).toContain('Invited');

    component.onRowAction(invited, 'resend');
    component.onRowAction(invited, 'paper');
    component.onRowAction(pending, 'replace');
    expect([resent, papers, replaced]).toEqual([['p1'], ['p1'], ['p3']]);
  });

  it('filters rows by the search', () => {
    const { component } = create({ editable: true, drafts: [draft, { ...draft, name: 'Bob', company: '' }] });

    component.query.set('acme');
    expect(component.filteredRows().map((row) => row.name)).toEqual(['Ann']);
  });

  it('offers nothing after completion', () => {
    const { component } = create({ documentStatus: 'completed', parties: [party({})] });

    expect(component.rowMenu(component.rows()[0])).toEqual([]);
  });
});
