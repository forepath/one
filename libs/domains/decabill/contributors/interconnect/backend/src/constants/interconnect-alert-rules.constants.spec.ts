import { INTERCONNECT_ALERT_RULES } from './interconnect-alert-rules.constants';

it('alert rules of Interconnect follow its notices', () => {
  expect(
    INTERCONNECT_ALERT_RULES.map(({ key, condition, enabledByDefault }) => [key, condition, enabledByDefault]),
  ).toEqual([
    ['link-down', { type: 'notice', code: 'interconnect.link_down' }, undefined],
    ['join-failed', { type: 'notice', code: 'interconnect.join_failed' }, false],
  ]);
});
