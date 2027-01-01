import { hashForJobId } from '../job-id.util';

import { findHiddenFieldsInId } from './job-id-fields.utils';

describe('findHiddenFieldsInId', () => {
  it('finds fields that can be read in the id but are not visible', () => {
    const id = ({ orderId, email }: { orderId: string; email: string }) => ['order', orderId, `to-${email}`];

    expect(findHiddenFieldsInId({ id, visible: ['orderId'] })).toEqual(['email']);
    expect(findHiddenFieldsInId({ id, visible: ['orderId', 'email'] })).toEqual([]);
  });

  it('accepts the tenant, hashed values and jobs without an own id', () => {
    const id = ({ tenantId, email }: { tenantId: string; email: string }) => [tenantId, hashForJobId(email)];

    expect(findHiddenFieldsInId({ id })).toEqual([]);
    expect(findHiddenFieldsInId({})).toEqual([]);
  });
});
