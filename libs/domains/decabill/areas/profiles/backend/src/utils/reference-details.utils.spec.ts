import { listMissingDetails, referenceKey, toAuditedChanges } from './reference-details.utils';

describe('details of references', () => {
  const route = { email: 'a@example.com', cc: [] };

  it('are the same for values that only differ in upper and lower case', () => {
    expect(referenceKey({ kind: 'order', value: 'PO-1' })).toBe(referenceKey({ kind: 'order', value: 'po-1' }));
    expect(referenceKey({ kind: 'order', value: 'PO-1' })).not.toBe(referenceKey({ kind: 'project', value: 'PO-1' }));
  });

  it('are only added where nothing is stored', () => {
    const stored = { label: 'Framework', issuedOn: null, notificationRoute: null } as never;

    expect(
      listMissingDetails(stored, {
        label: 'Other',
        issuedOn: '2026-12-10',
        validUntil: null,
        notificationRoute: route,
      }),
    ).toEqual({ issuedOn: '2026-12-10', notificationRoute: route });
  });

  it('never show an address in the audit log', () => {
    const changes = toAuditedChanges({ label: 'A' }, { label: 'B', notificationRoute: route });

    expect(changes).toMatchObject({ label: { from: 'A', to: 'B' }, notificationRoute: { from: false, to: true } });
    expect(JSON.stringify(changes)).not.toContain('example.com');
    expect(toAuditedChanges({}, {})).not.toHaveProperty('notificationRoute');
  });
});
