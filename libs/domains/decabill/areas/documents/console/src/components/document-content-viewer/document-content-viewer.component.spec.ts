import { TestBed } from '@angular/core/testing';

import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';

import { DocumentContentViewerComponent } from './document-content-viewer.component';

describe('DocumentContentViewerComponent', () => {
  const field = {
    id: 'f1',
    type: 'signature',
    roleKey: 'client',
    filled: true,
    areas: [
      { page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.1 },
      { page: 2, x: 0, y: 0, w: 1, h: 1 },
    ],
  };

  function create(parties: unknown[], roles: unknown[] = [{ key: 'client', label: 'Client' }]) {
    TestBed.configureTestingModule({ providers: [{ provide: PdfPagesFacade, useValue: { open: jest.fn() } }] });

    const fixture = TestBed.createComponent(DocumentContentViewerComponent);

    fixture.componentRef.setInput('fields', [field]);
    fixture.componentRef.setInput('roles', roles);
    fixture.componentRef.setInput('parties', parties);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('shows each area on its page with the person who signs', () => {
    const viewer = create([
      { roleKey: 'client', status: 'replaced', name: 'Old' },
      { roleKey: 'client', status: 'signed', name: 'Jane', email: 'jane@example.com' },
    ]);

    expect(viewer.boxesOn(1)).toEqual([expect.objectContaining({ key: 'f1_0', x: 0.1, filled: true })]);
    expect(viewer.boxesOn(2)).toHaveLength(1);
    expect(viewer.boxesOn(1)[0].label).toContain('(Jane)');
  });

  it('falls back to the name of the role', () => {
    expect(create([]).boxes()[0].label).toContain('(Client)');
    TestBed.resetTestingModule();
    expect(create([], []).boxes()[0].label).toContain('(client)');
  });
});
