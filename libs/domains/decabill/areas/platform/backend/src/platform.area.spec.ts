import platform from './platform.area';

describe('the area every other area stands on', () => {
  it('tells listeners of webhooks about changed settings, behind the permission for settings', () => {
    expect(platform.key).toBe('platform');
    expect(platform.events?.map(({ type, scope, webhook }) => ({ type, scope, webhook }))).toEqual([
      { type: 'setting.updated', scope: 'settings:admin', webhook: true },
      { type: 'setting.deleted', scope: 'settings:admin', webhook: true },
    ]);
  });
});
