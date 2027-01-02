import { CUSTOMERS_LIVE } from '../constants/profiles-live.constants';

import { ProfileEventsService } from './profile-events.service';

describe('ProfileEventsService', () => {
  const events = { publish: jest.fn() };
  const live = { changed: jest.fn() };
  const service = new ProfileEventsService(events as never, live as never);

  beforeEach(() => jest.clearAllMocks());

  it('tells the customer about its profile, without names and addresses', () => {
    const profile = { id: 'p1', userId: 'u1', customerNumber: 'CUS-1', language: 'de', email: 'a@example.com' };

    service.publishCustomer('created', profile);
    service.publishCustomer('updated', { id: 'p1', userId: 'u1' }, ['currency']);

    expect(events.publish.mock.calls).toEqual([
      ['customer_profile.created', { profileId: 'p1', userId: 'u1', customerNumber: 'CUS-1', language: 'de' }, 'u1'],
      [
        'customer_profile.updated',
        { profileId: 'p1', userId: 'u1', customerNumber: null, language: null, changed: ['currency'] },
        'u1',
      ],
    ]);
  });

  it('tells the customer that its profile is gone, other changes are noticed by themselves', () => {
    service.publishCustomer('updated', { id: 'p1', userId: 'u1' });
    expect(live.changed).not.toHaveBeenCalled();

    service.publishCustomer('deleted', { id: 'p1', userId: 'u1' });
    expect(live.changed).toHaveBeenCalledWith(CUSTOMERS_LIVE, { id: 'p1', action: 'deleted', userIds: ['u1'] });
  });

  it('announces suppliers and employees to staff only', () => {
    service.publishSupplier('deleted', { id: 's1', supplierNumber: 'SUP-1' });
    service.publishEmployee('updated', { id: 'e1', userId: 'u1', employeeNumber: 'EMP-1' }, ['city']);

    expect(events.publish.mock.calls).toEqual([
      ['supplier_profile.deleted', { profileId: 's1', supplierNumber: 'SUP-1' }],
      [
        'employee_profile.updated',
        { profileId: 'e1', userId: 'u1', employeeNumber: 'EMP-1', language: null, changed: ['city'] },
      ],
    ]);
  });

  it('names the changed entry of the custom data, never its value', () => {
    const profile = { id: 'p1', userId: 'u1', customData: { erp: 'secret' } };

    service.publishCustomData('customer', 'added', profile, 'erp');
    service.publishCustomData('employee', 'updated', profile, 'erp');
    service.publishCustomData('supplier', 'deleted', { id: 's1' }, 'erp');

    expect(events.publish.mock.calls).toEqual([
      ['customer_profile.custom_data_added', { profileId: 'p1', userId: 'u1', key: 'erp' }, 'u1'],
      ['employee_profile.custom_data_updated', { profileId: 'p1', userId: 'u1', key: 'erp' }, undefined],
      ['supplier_profile.custom_data_deleted', { profileId: 's1', key: 'erp' }, undefined],
    ]);
  });
});
