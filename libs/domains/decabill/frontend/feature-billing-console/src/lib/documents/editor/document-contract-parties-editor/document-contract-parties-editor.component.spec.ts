import { TestBed } from '@angular/core/testing';
import type { TemplateBlock } from '@forepath/decabill/frontend/data-access-billing-console';

import { DocumentContractPartiesEditorComponent } from './document-contract-parties-editor.component';

type PartiesBlock = Extract<TemplateBlock, { type: 'contract_parties' }>;

describe('DocumentContractPartiesEditorComponent', () => {
  const block: PartiesBlock = {
    id: 'p1',
    type: 'contract_parties',
    title: { en: 'Parties', de: 'Vertragsparteien' },
    entries: [{ id: 'e1', label: { en: 'Client', de: 'Kunde' }, source: { type: 'role', role: 'client' } }],
  };

  function create() {
    TestBed.configureTestingModule({});

    const fixture = TestBed.createComponent(DocumentContractPartiesEditorComponent);
    const emitted: PartiesBlock[] = [];

    fixture.componentRef.setInput('block', block);
    fixture.componentRef.setInput('language', 'de');
    fixture.componentRef.setInput('languages', ['en', 'de']);
    fixture.componentRef.setInput('roles', [{ key: 'client', label: 'Kunde' }]);
    fixture.componentInstance.blockChange.subscribe((value) => emitted.push(value as PartiesBlock));
    fixture.detectChanges();

    return { fixture, emitted, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('renders the entries with their source', () => {
    const { element, component } = create();

    expect(element.querySelectorAll('[data-testid="doc-parties-entry"]')).toHaveLength(1);
    expect(component.sourceValue(block.entries[0])).toBe('role:client');
  });

  it('adds an entry for the first role and edits the active language label', () => {
    const { component, emitted } = create();

    component.addEntry();
    expect(emitted[0].entries[1]).toEqual(
      expect.objectContaining({ label: { en: '', de: '' }, source: { type: 'role', role: 'client' } }),
    );

    component.setLabel(0, 'Auftraggeber');
    expect(emitted[1].entries[0].label).toEqual({ en: 'Client', de: 'Auftraggeber' });

    component.setTitle('Parteien');
    expect(emitted[2].title).toEqual({ en: 'Parties', de: 'Parteien' });
  });

  it('switches to the issuer or typed details', () => {
    const { component, emitted } = create();

    component.setSource(0, 'issuer');
    expect(emitted[0].entries[0].source).toEqual({ type: 'issuer' });

    component.setSource(0, 'custom');
    expect(emitted[1].entries[0].source).toEqual({ type: 'custom', name: '' });
  });

  it('edits typed details and address lines', () => {
    const { fixture, component, emitted } = create();

    fixture.componentRef.setInput('block', {
      ...block,
      entries: [{ ...block.entries[0], source: { type: 'custom', name: 'ACME' } }],
    });
    component.setCustom(0, 'company', 'ACME GmbH');
    component.setAddress(0, 'Main St 1\n12345 Town');

    expect(emitted[0].entries[0].source).toEqual({ type: 'custom', name: 'ACME', company: 'ACME GmbH' });
    expect(emitted[1].entries[0].source).toEqual({
      type: 'custom',
      name: 'ACME',
      addressLines: ['Main St 1', '12345 Town'],
    });
  });
});
