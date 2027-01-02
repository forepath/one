import {
  emptyRouteForm,
  emptyRuleForm,
  isRouteFormValid,
  isRuleFormValid,
  routeInput,
  ruleInput,
} from './network-rule-form.utils';

describe('forms for rules and routes', () => {
  const interfaces = ['eth0'];

  it('sends only what is filled in', () => {
    expect(ruleInput(emptyRuleForm(), true)).toEqual({ action: 'allow', protocol: 'tcp', family: 'both' });
    expect(
      ruleInput(
        { ...emptyRuleForm(), port: ' 443 ', source: '10.0.0.0/8', inInterface: 'eth0', comment: ' Web ' },
        true,
      ),
    ).toEqual({
      action: 'allow',
      protocol: 'tcp',
      port: '443',
      source: '10.0.0.0/8',
      inInterface: 'eth0',
      comment: 'Web',
    });
    expect(ruleInput({ ...emptyRuleForm(), inInterface: 'eth0' }, false)).not.toHaveProperty('inInterface');
  });

  it('refuses ports without TCP or UDP, foreign interfaces and long comments', () => {
    expect(isRuleFormValid({ ...emptyRuleForm(), port: '80' }, interfaces)).toBe(true);
    expect(isRuleFormValid({ ...emptyRuleForm(), protocol: 'gre', port: '47' }, interfaces)).toBe(false);
    expect(isRuleFormValid({ ...emptyRuleForm(), inInterface: 'dic-1' }, interfaces)).toBe(false);
    expect(isRuleFormValid({ ...emptyRuleForm(), destination: 'office' }, interfaces)).toBe(false);
    expect(isRuleFormValid({ ...emptyRuleForm(), comment: 'x'.repeat(65) }, interfaces)).toBe(false);
  });

  it('needs a gateway or an interface for a route', () => {
    const form = { ...emptyRouteForm(), destination: '10.0.0.0/8' };

    expect(isRouteFormValid(form)).toBe(false);
    expect(isRouteFormValid({ ...form, interface: 'eth0', metric: 'x' })).toBe(false);
    expect(isRouteFormValid({ ...form, gateway: '10.0.0.1' })).toBe(true);
    expect(routeInput({ ...form, gateway: ' 10.0.0.1 ', metric: '100' })).toEqual({
      destination: '10.0.0.0/8',
      gateway: '10.0.0.1',
      metric: 100,
    });
  });
});
