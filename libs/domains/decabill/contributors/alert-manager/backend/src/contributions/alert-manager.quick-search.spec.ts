import { ALERT_QUICK_SEARCH } from './alert-manager.quick-search';

describe('ALERT_QUICK_SEARCH', () => {
  it('finds channels and presets on their pages, for customers and staff', () => {
    expect(ALERT_QUICK_SEARCH).toHaveLength(4);
    expect(new Set(ALERT_QUICK_SEARCH.map(({ type }) => type))).toEqual(
      new Set(['alert-manager.channel', 'alert-manager.preset']),
    );
  });

  it('never shows the address of a channel', () => {
    expect(JSON.stringify(ALERT_QUICK_SEARCH)).not.toContain('target');
  });
});
