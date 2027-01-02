import {
  assertRestoreConfirmed,
  assertVolumeLimit,
  basisOf,
  changedVolume,
  confirmation,
  isoTime,
  isSame,
  mayMove,
  notReady,
  searchedAgain,
  serviceNames,
} from './volume-answers.utils';

const user = (stack: string, service = 'db') => ({ stack, service, target: '/data', constraints: [] });
const row = (overrides: object = {}) =>
  ({
    id: 'v1',
    stackName: 'shop',
    key: 'data',
    kind: 'volume',
    perServer: false,
    itemId: 'a',
    placedAt: null,
    decision: null,
    state: 'planned',
    reason: null,
    candidates: [],
    users: [user('shop')],
    ...overrides,
  }) as never;

describe('volume-answers.utils', () => {
  it('confirms the same things in any order, and nothing else', () => {
    expect(confirmation(['a', 'b'])).toBe(confirmation(['b', 'a']));
    expect(confirmation(['a', 'b'])).not.toBe(confirmation(['a']));
    expect(confirmation(['a'])).toMatch(/^[0-9a-f]{32}$/);
  });

  it('asks for the age of restored data and takes exactly that answer', () => {
    const volumes = [{ id: 'v1', key: 'data', restoredAt: '2026-12-01T00:00:00.000Z', backupAt: null }] as never;
    let confirm = '';

    try {
      assertRestoreConfirmed(volumes, undefined);
    } catch (error) {
      const response = (error as { getResponse(): { code: string; confirm: string } }).getResponse();

      expect(response.code).toBe('CONTAINER_SWARM_VOLUME_RESTORED');
      confirm = response.confirm;
    }

    expect(() => assertRestoreConfirmed(volumes, confirm)).not.toThrow();
    expect(() => assertRestoreConfirmed(volumes, 'other')).toThrow('Everything written after the backup is lost');
  });

  it('limits the volumes of a swarm', () => {
    const rows = Array.from({ length: 50 }, () => row({ users: [user('other')] })) as never[];

    expect(() => assertVolumeLimit(rows, 'shop', 0, 0)).not.toThrow();
    expect(() => assertVolumeLimit(rows, 'shop', 1_000, 0)).toThrow('A swarm can have at most');
    expect(() => assertVolumeLimit(rows, 'other', 1, 1_000)).toThrow('A swarm can have at most');
  });

  it('only calls data movable that is there or on its way', () => {
    expect(mayMove(row())).toBe(false);
    expect(mayMove(row({ placedAt: new Date() }))).toBe(true);
    expect(mayMove(row({ decision: { action: 'take_over', itemId: 'a', source: 'x' } }))).toBe(true);
  });

  it('searches once more only when there may be data', () => {
    expect(searchedAgain(row()).reason).toBeNull();
    expect(searchedAgain(row({ placedAt: new Date() })).reason).toBe('searching');
  });

  it('notices every change a plan depends on, in any order', () => {
    const other = row({ id: 'v2', key: 'more' });

    expect(basisOf([row(), other])).toBe(basisOf([other, row()]));
    expect(basisOf([row()])).not.toBe(basisOf([row({ itemId: 'b' })]));
    expect(basisOf([row()])).not.toBe(basisOf([row({ users: [] })]));
  });

  it('compares and names volumes and services', () => {
    expect(isSame(row(), { stackName: 'shop', key: 'data' } as never)).toBe(true);
    expect(isSame(row(), { stackName: '', key: 'data' } as never)).toBe(false);
    expect(serviceNames([user('shop'), user('shop'), user('web', 'app')] as never)).toEqual(['shop_db', 'web_app']);
  });

  it('shows the volume as it is now when it changed', () => {
    expect(changedVolume({ key: 'data' }, { id: 'v1' } as never).getResponse()).toMatchObject({
      code: 'CONTAINER_SWARM_VOLUME_CHANGED',
      volumes: [{ id: 'v1' }],
    });
    expect(changedVolume({ key: 'data' }).getResponse()).not.toHaveProperty('volumes');
    expect(notReady('Later').getResponse()).toEqual({ message: 'Later', code: 'CONTAINER_SWARM_VOLUME_NOT_READY' });
  });

  it('turns seconds into a time', () => {
    expect([isoTime(0), isoTime(null)]).toEqual(['1970-01-01T00:00:00.000Z', null]);
  });
});
