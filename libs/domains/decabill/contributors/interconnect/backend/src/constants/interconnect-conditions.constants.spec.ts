import { INTERCONNECT_CONDITIONS } from './interconnect-conditions.constants';

it('conditions of Interconnect count each link that is down once, on either end, only in the tenant', () => {
  const [linkDown] = INTERCONNECT_CONDITIONS;

  expect(INTERCONNECT_CONDITIONS).toHaveLength(1);
  expect(linkDown).toMatchObject({
    name: 'interconnect_link_down',
    severity: 'warning',
    scope: 'interconnect:read',
  });
  expect(linkDown.select).toContain('COUNT(DISTINCT l.id)');
  expect(linkDown.select).toContain('(m.id = l.member_a_id OR m.id = l.member_b_id)');
  expect(linkDown.select).toContain('m.tenant_id = $1');
  expect(linkDown.select).toContain('l.tenant_id = m.tenant_id');
});
