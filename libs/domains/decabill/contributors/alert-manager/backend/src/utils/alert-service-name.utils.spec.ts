import { alertServiceName } from './alert-service-name.utils';

describe('name of a service', () => {
  const item = { id: 'i', configSnapshot: {}, subscription: { number: 'SUB-1', plan: { name: 'Small' } } };

  it('is the alias, the plan, the host name or the number', () => {
    expect(alertServiceName({ ...item, displayName: ' Shop ' } as never)).toBe('Shop');
    expect(alertServiceName(item as never)).toBe('Small');
    expect(alertServiceName({ ...item, hostname: 'web' } as never, { number: 'SUB-1' })).toBe('web');
    expect(alertServiceName(item as never, { number: 'SUB-1' })).toBe('SUB-1');
  });
});
