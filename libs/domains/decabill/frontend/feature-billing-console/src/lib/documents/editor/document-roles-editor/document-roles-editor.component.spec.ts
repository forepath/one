import { TestBed } from '@angular/core/testing';
import type { DocumentLocalizedRole } from '@forepath/decabill/frontend/data-access-billing-console';

import { DocumentRolesEditorComponent } from './document-roles-editor.component';

describe('DocumentRolesEditorComponent', () => {
  function create(roles: DocumentLocalizedRole[]) {
    TestBed.configureTestingModule({});

    const fixture = TestBed.createComponent(DocumentRolesEditorComponent);
    const emitted: DocumentLocalizedRole[][] = [];

    fixture.componentRef.setInput('roles', roles);
    fixture.componentRef.setInput('language', 'de');
    fixture.componentRef.setInput('languages', ['en', 'de']);
    fixture.componentInstance.rolesChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();

    return { fixture, emitted, element: fixture.nativeElement as HTMLElement };
  }

  it('renders one row per role and adds a role with labels for every language', () => {
    const { fixture, emitted, element } = create([{ key: 'client', label: { en: 'Client', de: 'Kunde' } }]);

    expect(element.querySelectorAll('[data-testid="doc-role-row"]')).toHaveLength(1);
    element.querySelector<HTMLButtonElement>('[data-testid="fpc-list-editor-add"]')?.click();

    expect(emitted[0][1]).toEqual({ key: 'role_2', label: { en: '', de: '' } });
    expect(fixture.componentInstance.itemLabel(emitted[0][0])).toBe('Kunde');
  });

  it('edits the label of the active language and the key', () => {
    const { fixture, emitted } = create([{ key: 'client', label: { en: 'Client', de: 'Kunde' } }]);

    fixture.componentInstance.setLabel(0, 'Auftraggeber');
    fixture.componentInstance.setKey(0, ' Buyer ');

    expect(emitted[0][0].label).toEqual({ en: 'Client', de: 'Auftraggeber' });
    expect(emitted[1][0].key).toBe('buyer');
  });

  it('flags invalid and duplicate keys', () => {
    const roles = [
      { key: 'client', label: {} },
      { key: 'client', label: {} },
      { key: '1x', label: {} },
    ];
    const { fixture } = create(roles);

    expect(fixture.componentInstance.keyInvalid(roles[0], 0)).toBe(true);
    expect(fixture.componentInstance.keyInvalid(roles[2], 2)).toBe(true);
  });

  it('removes a role', () => {
    const { emitted, element } = create([{ key: 'client', label: { de: 'Kunde' } }]);

    element.querySelector<HTMLButtonElement>('[data-testid="fpc-list-editor-remove"]')?.click();

    expect(emitted[0]).toEqual([]);
  });
});
