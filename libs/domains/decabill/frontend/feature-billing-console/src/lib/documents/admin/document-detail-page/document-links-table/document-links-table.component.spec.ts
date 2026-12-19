import { TestBed } from '@angular/core/testing';
import type { AdminDocumentLink } from '@forepath/decabill/frontend/data-access-billing-console';

import { DocumentLinksTableComponent } from './document-links-table.component';

jest.mock('../../../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('DocumentLinksTableComponent', () => {
  const link: AdminDocumentLink = {
    id: 'l1',
    linkType: 'offer',
    targetId: '11111111-1111-4111-8111-111111111111',
    label: 'OFF-2026-001',
    createdAt: '2026-12-18T10:00:00Z',
  };

  function create() {
    TestBed.configureTestingModule({});

    const fixture = TestBed.createComponent(DocumentLinksTableComponent);

    fixture.componentRef.setInput('links', [link]);
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('lists links with type and label in the table', () => {
    const { element } = create();

    expect(element.querySelector('[data-testid="doc-links-table"]')?.textContent).toContain('OFF-2026-001');
    expect(element.querySelector('[data-testid="doc-link-add"]')).not.toBeNull();
  });

  it('removes a link after the confirmation', () => {
    const { component } = create();
    const removed: AdminDocumentLink[] = [];

    component.remove.subscribe((value) => removed.push(value));
    expect(component.rowMenu().map((item) => item.id)).toEqual(['remove']);

    component.onRowAction(link, 'remove');
    expect(component.removeOpen()).toBe(true);
    expect(removed).toEqual([]);

    component.confirmRemove();
    expect(removed).toEqual([link]);
    expect(component.removeOpen()).toBe(false);
  });

  it('adds the picked link target from the dialog', () => {
    const { component } = create();
    const added: unknown[] = [];

    component.add.subscribe((value) => added.push(value));
    component.openForm();
    expect(component.formOpen()).toBe(true);

    component.setType('vehicle');
    expect(component.parentType()).toBeNull();
    component.submit();
    expect(added).toEqual([]);

    component.targetId.set('22222222-2222-4222-8222-222222222222');
    component.submit();
    expect(added).toEqual([{ linkType: 'vehicle', targetId: '22222222-2222-4222-8222-222222222222' }]);
    expect(component.formOpen()).toBe(false);
  });

  it('scopes child types to their parent (customer references search the customer account)', () => {
    const { component } = create();

    component.openForm();
    component.setType('customer_reference');
    expect(component.parentType()).toBe('customer_profile');
    expect(component.parentId()).toBeNull();

    component.parentOption.set({ id: 'profile-1', userId: 'user-1', primary: 'Acme' });
    expect(component.parentId()).toBe('user-1');

    component.setType('project_ticket');
    expect(component.parentType()).toBe('project');
    expect(component.parentOption()).toBeNull();
    component.parentOption.set({ id: 'project-1', primary: 'Website' });
    expect(component.parentId()).toBe('project-1');
  });

  it('filters links by the search', () => {
    const { component } = create();

    component.query.set('nothing');
    expect(component.filteredLinks()).toEqual([]);
    component.query.set('off-2026');
    expect(component.filteredLinks()).toEqual([link]);
  });
});
