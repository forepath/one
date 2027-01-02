import { NOTIFICATION_ROUTING_GROUPS } from '@decabill/notifications-api';

import { ROUTING_NOTICE_EMAIL } from '../constants/routing-notice-email.constants';

import { PROFILE_EVENTS, ROUTING_CHANGED_EVENT } from './profiles.events';

describe('PROFILE_EVENTS', () => {
  it('keep their names and who may hear them', () => {
    const scopes = Object.fromEntries(PROFILE_EVENTS.map(({ type, scope }) => [type, scope]));

    expect(PROFILE_EVENTS).toHaveLength(25);
    expect(scopes).toMatchObject({
      'customer_profile.created': 'customer_profile:read',
      'customer_profile.custom_data_added': 'customer_profile:read',
      'customer_trust.level_changed': 'customer_profile:read',
      'supplier_profile.deleted': 'supplier_profile:admin',
      'supplier_trust.level_changed': 'supplier_profile:admin',
      'employee_profile.updated': 'employee_profile:admin',
      'customer_reference.created': 'references:read',
    });
  });

  it('can be used for webhooks, except for the warning about routes, which is only an email', () => {
    const emailsOnly = PROFILE_EVENTS.filter(({ webhook }) => !webhook);

    expect(emailsOnly.map(({ type }) => type)).toEqual([ROUTING_CHANGED_EVENT]);
    expect(PROFILE_EVENTS.filter(({ notice }) => notice)).toEqual([]);
    expect(PROFILE_EVENTS.filter(({ email }) => email)).toEqual(emailsOnly);
  });

  it('has every text of the warning in both languages', () => {
    const { html, text, messages } = ROUTING_NOTICE_EMAIL;
    const used = [...`${html}${text}`.matchAll(/"(email\.notificationRoutingChanged\.[\w.]+)"/g)].map(([, key]) => key);
    const groups = NOTIFICATION_ROUTING_GROUPS.map((group) => `email.notificationRoutingChanged.group.${group}`);

    for (const language of ['en', 'de']) {
      expect(Object.keys(messages[language])).toEqual(
        expect.arrayContaining([...used, ...groups, 'email.notificationRoutingChanged.subject']),
      );
    }
  });
});
