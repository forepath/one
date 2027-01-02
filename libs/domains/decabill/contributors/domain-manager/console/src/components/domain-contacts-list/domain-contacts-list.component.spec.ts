import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { CONTACT, createNotify, findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { DomainContactsListComponent } from './domain-contacts-list.component';

describe('DomainContactsListComponent', () => {
  let contacts: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;
  const used = { ...CONTACT, domainCount: 2 };

  function create(adminMode = false) {
    const fixture = TestBed.createComponent(DomainContactsListComponent);

    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    contacts = {
      list: jest.fn(() => of([CONTACT])),
      delete: jest.fn(() => of(undefined)),
      sendToRegistrars: jest.fn(() => of([])),
    };
    notify = createNotify();
    TestBed.configureTestingModule({
      imports: [DomainContactsListComponent],
      providers: provideDomainManagerTesting({ contacts, notify }),
    });
  });

  it('lets customers change their contacts, and delete those no domain uses', () => {
    const fixture = create();
    const ids = (row: typeof CONTACT): string[] => fixture.componentInstance.rowMenu(row).map(({ id }) => id);

    expect(ids(CONTACT)).toEqual(['edit', 'copy-id', 'delete']);
    expect(ids(used)).toEqual(['edit', 'copy-id']);
    expect(findByTestId(fixture, 'domain-contacts-add')).not.toBeNull();
  });

  it('only shows them to staff', () => {
    const fixture = create(true);

    expect(contacts['list']).toHaveBeenCalledWith(true);
    expect(fixture.componentInstance.rowMenu(CONTACT).map(({ id }) => id)).toEqual(['copy-id']);
    expect(findByTestId(fixture, 'domain-contacts-add')).toBeNull();
    fixture.componentInstance.edit(CONTACT);
    expect(fixture.componentInstance.modalOpen()).toBe(false);
  });

  it('deletes a contact after a question and keeps it open when that fails', () => {
    const list = create().componentInstance;

    contacts['delete'].mockReturnValueOnce(throwError(() => new Error('In use')));
    list.onRowAction(CONTACT, 'delete');
    expect(list.deleteMessage()).toBe('Delete the contact Demo?');
    list.confirmDelete();
    expect([list.deleteOpen(), notify.error.mock.calls]).toEqual([true, [['In use']]]);
    list.confirmDelete();
    expect(list.deleteOpen()).toBe(false);
    expect(contacts['list']).toHaveBeenCalledTimes(2);
  });

  it('asks whether the registrars get the new details of a contact in use', () => {
    const list = create().componentInstance;

    list.onSaved(CONTACT);
    expect(list.applyOpen()).toBe(false);
    list.onSaved(used);
    expect(list.applyOpen()).toBe(true);
    list.sendToRegistrars();
    expect(contacts['sendToRegistrars']).toHaveBeenCalledWith('c1');
    expect(list.applyOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('New contact details sent to the registrar.');

    contacts['sendToRegistrars'].mockReturnValue(of(['a.com', 'b.com']));
    list.onSaved(used);
    list.sendToRegistrars();
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('a.com, b.com'));
  });
});
