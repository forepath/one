import { value, fails } from '../../testing/interconnect-validation.testing';

import {
  validateAsn,
  validatePortInRange,
  validateListenPort,
  validateMtu,
  validateVni,
  validateGreKey,
  validateOspfArea,
  validateMetric,
} from './interconnect-numbers.utils';
describe('interconnect-numbers.utils', () => {
  it('validates ASNs, ports, MTU, VNI, GRE keys and OSPF areas', () => {
    expect(value(validateAsn('4200000001'))).toBe(4200000001);
    expect(fails(validateAsn(65000))).toBe(true);
    expect(value(validateAsn(65000, { min: 1, max: 4294967294 }))).toBe(65000);
    expect(value(validatePortInRange('51830', { start: 51820, end: 52819 }))).toBe(51830);
    expect(fails(validatePortInRange(22, { start: 51820, end: 52819 }))).toBe(true);
    expect(value(validateListenPort(''))).toBeNull();
    expect(value(validateListenPort(51820))).toBe(51820);
    expect(fails(validateListenPort(70000))).toBe(true);
    expect(value(validateMtu(null))).toBeNull();
    expect(value(validateMtu('1400'))).toBe(1400);
    expect(fails(validateMtu(1000))).toBe(true);
    expect(value(validateVni(4242))).toBe(4242);
    expect(fails(validateVni(0))).toBe(true);
    expect(fails(validateVni(16_777_216))).toBe(true);
    expect(value(validateGreKey(42))).toBe(42);
    expect(fails(validateGreKey(-1))).toBe(true);
    expect(value(validateOspfArea(undefined))).toBe('0.0.0.0');
    expect(value(validateOspfArea(1))).toBe('0.0.0.1');
    expect(value(validateOspfArea('0.0.0.5'))).toBe('0.0.0.5');
    expect(fails(validateOspfArea('backbone'))).toBe(true);
    expect(value(validateMetric(undefined, 100))).toBe(100);
    expect(fails(validateMetric(70000, 100))).toBe(true);
  });
});
