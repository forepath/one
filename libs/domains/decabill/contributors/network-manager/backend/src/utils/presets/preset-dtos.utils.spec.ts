import { isStopped, networkServiceName, toPresetDto, toServicePresetDto } from './preset-dtos.utils';

const at = new Date('2027-01-01T10:00:00Z');
const rule = {
  id: 'r1',
  enabled: true,
  action: 'allow',
  protocol: 'tcp',
  portFrom: 80,
  portTo: 90,
  source: null,
  family: 'both',
  comment: '',
};
const preset = {
  id: 'p1',
  kind: 'firewall',
  userId: null,
  name: 'Web',
  description: '',
  version: 3,
  spec: { rules: [rule] },
  rolloutState: 'running',
  createdAt: at,
  updatedAt: at,
} as never;
const assignment = (state: string, extra: object = {}) =>
  ({
    id: 'a1',
    kind: 'firewall',
    subscriptionId: 'sub-1',
    itemId: 'item-1',
    state,
    rolloutHeld: false,
    overrides: { r1: false, gone: true },
    issues: [],
    error: null,
    appliedVersion: 2,
    appliedSpec: null,
    appliedAt: at,
    ...extra,
  }) as never;

describe('what the API says about presets', () => {
  it('names a service by what people call it', () => {
    const service = { id: 'item-1', displayName: ' ', hostname: 'web-1', subscription: { number: 'SUB-1' } };

    expect(networkServiceName(service as never)).toBe('web-1');
    expect(networkServiceName({ id: 'item-1' } as never)).toBe('item-1');
  });

  it('shows provided presets read-only to customers, with the state of their own services', () => {
    expect(toPresetDto(preset, { userId: 'user-1' }, [assignment('sync')])).toMatchObject({
      userId: null,
      provided: true,
      readOnly: true,
      // It runs for others
      rolloutState: 'idle',
      assignmentCounts: { pending: 0, sync: 1, update_available: 0, failed: 0 },
      rules: [expect.objectContaining({ port: '80-90', comment: null })],
      ips: null,
    });
    expect(toPresetDto(preset, { asAdmin: true }, [assignment('pending')])).toMatchObject({
      readOnly: false,
      rolloutState: 'running',
    });
  });

  it('is halted after a failure and for services that wait behind one', () => {
    expect([assignment('failed'), assignment('pending', { rolloutHeld: true })].map(isStopped)).toEqual([true, true]);
    expect(toPresetDto(preset, { asAdmin: true }, [assignment('failed')]).rolloutState).toBe('halted');
  });

  it('drops overrides of rules that are gone', () => {
    expect(toServicePresetDto(assignment('sync'), preset, 'Shop')).toMatchObject({
      presetName: 'Web',
      serviceName: 'Shop',
      overrides: { r1: false },
      version: 3,
      appliedVersion: 2,
      appliedAt: at.toISOString(),
    });
  });
});
