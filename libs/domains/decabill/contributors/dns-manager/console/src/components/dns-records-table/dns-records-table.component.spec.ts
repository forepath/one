import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';

import { createNotify, findByTestId, provideDnsManagerTesting, RECORD } from '../../testing/dns-manager.testing';
import type { DnsRecordTarget } from '../../types/dns-records.types';

import { DnsRecordsTableComponent } from './dns-records-table.component';

const DOMAIN_TARGET: DnsRecordTarget = { kind: 'domain', domainId: 'z1', adminMode: false };

describe('DnsRecordsTableComponent', () => {
  let domains: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;
  let clipboard: { copy: jest.Mock };
  let fixture: ComponentFixture<DnsRecordsTableComponent>;
  let table: DnsRecordsTableComponent;

  beforeEach(() => {
    domains = {
      listRecords: jest.fn(() => of([RECORD])),
      createRecord: jest.fn(() => of(RECORD)),
      updateRecord: jest.fn(() => of(RECORD)),
      deleteRecord: jest.fn(() => of(undefined)),
    };
    notify = createNotify();
    clipboard = { copy: jest.fn() };
    TestBed.configureTestingModule({
      imports: [DnsRecordsTableComponent],
      providers: provideDnsManagerTesting({ domains, notify, clipboard }),
    });
    fixture = TestBed.createComponent(DnsRecordsTableComponent);
    fixture.componentRef.setInput('target', DOMAIN_TARGET);
    fixture.componentRef.setInput('writable', true);
    fixture.componentRef.setInput('providerTypes', ['A', 'CNAME', 'MX']);
    fixture.detectChanges();
    table = fixture.componentInstance;
  });

  it('never shows the records of the previous domain', () => {
    expect(table.records()).toEqual([RECORD]);
    domains['listRecords'].mockReturnValue(NEVER);
    fixture.componentRef.setInput('target', { ...DOMAIN_TARGET, domainId: 'z2' });
    fixture.detectChanges();
    expect(domains['listRecords']).toHaveBeenLastCalledWith('z2', false);
    expect([table.records(), table.loading()]).toEqual([[], true]);
  });

  it('changes only records of writable domains that nobody else manages', () => {
    const ids = (patch: object): string[] => table.rowMenu({ ...RECORD, ...patch }).map(({ id }) => id);

    expect(ids({})).toEqual(['copy-name', 'copy-content', 'edit', 'delete']);
    expect(ids({ protected: true })).toEqual(['copy-name', 'copy-content']);
    expect(ids({ owner: { module: 'x', label: 'X' } })).toEqual(['copy-name', 'copy-content']);
    fixture.componentRef.setInput('writable', false);
    fixture.detectChanges();
    expect(ids({})).toEqual(['copy-name', 'copy-content']);
    expect(findByTestId(fixture, 'dns-record-add')).toBeNull();
  });

  it('adds a record and loads the records again', () => {
    table.openAddRecord();
    table.submitRecord();
    expect(domains['createRecord']).not.toHaveBeenCalled();

    table.recordForm = { ...table.recordForm, name: 'www', content: '192.0.2.1' };
    table.submitRecord();
    expect(domains['createRecord']).toHaveBeenCalledWith(
      'z1',
      expect.objectContaining({ type: 'A', name: 'www', content: '192.0.2.1' }),
      false,
    );
    expect(table.recordOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('Record saved.');
    expect(domains['listRecords']).toHaveBeenCalledTimes(2);
  });

  it('keeps the dialog open when a change is refused', () => {
    domains['updateRecord'].mockReturnValue(throwError(() => new Error('Invalid content')));
    table.onRecordAction(RECORD, 'edit');
    table.submitRecord();
    expect(domains['updateRecord']).toHaveBeenCalledWith('z1', 'r1', expect.any(Object), false);
    expect([table.recordOpen(), table.mutationError()]).toEqual([true, 'Invalid content']);
  });

  it('deletes a record once', () => {
    domains['deleteRecord'].mockReturnValueOnce(NEVER);
    table.onRecordAction(RECORD, 'delete');
    table.confirmDeleteRecord();
    table.confirmDeleteRecord();
    expect(domains['deleteRecord'].mock.calls).toEqual([['z1', 'r1', false]]);
  });

  it('needs a priority for mail servers and proxies only addresses and aliases', () => {
    fixture.componentRef.setInput('proxied', true);
    table.recordForm = { ...table.recordForm, type: 'MX', content: 'mail.example' };
    expect([table.needsPriority(), table.recordValid(), table.canProxy()]).toEqual([true, false, false]);
    table.recordForm = { ...table.recordForm, type: 'CNAME' };
    expect([table.needsPriority(), table.recordValid(), table.canProxy()]).toEqual([false, true, true]);
    expect(table.contentText({ ...RECORD, type: 'MX', priority: 10 })).toBe('10 192.0.2.1');
  });

  it('copies the full name and the content', () => {
    table.onRecordAction(RECORD, 'copy-name');
    table.onRecordAction(RECORD, 'copy-content');
    expect(clipboard.copy.mock.calls).toEqual([['www.shop.example'], ['192.0.2.1']]);
  });
});
