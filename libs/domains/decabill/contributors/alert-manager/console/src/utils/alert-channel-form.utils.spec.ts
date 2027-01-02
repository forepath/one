import { CHANNEL } from '../testing/alert-manager.testing';
import type { AlertChannel } from '../types/alert-manager.types';

import { channelForm, channelInput } from './alert-channel-form.utils';

const LOGIN: AlertChannel = {
  ...CHANNEL,
  id: 'login',
  kind: 'login_email',
  name: '',
  address: 'a@example.com',
  isDefault: true,
};

describe('alert channel form', () => {
  it('sends only what changed', () => {
    expect(channelInput(channelForm(LOGIN), LOGIN, false)).toEqual({ enabled: true, sendResolved: true });
    expect(channelInput(channelForm(CHANNEL), CHANNEL, false)).toEqual({
      name: 'Ops',
      enabled: true,
      sendResolved: true,
    });

    const email: AlertChannel = { ...CHANNEL, kind: 'email', address: 'a@example.com' };

    expect(channelInput(channelForm(email), email, false)).not.toHaveProperty('email');
    expect(channelInput({ ...channelForm(email), email: 'b@example.com' }, email, false)).toMatchObject({
      email: 'b@example.com',
    });
  });

  it('sends the address and the customer of a new channel', () => {
    const form = { ...channelForm(null), name: ' Team ', email: ' team@example.com ', userId: 'user-2' };

    expect(channelInput(form, null, true)).toMatchObject({ name: 'Team', email: 'team@example.com', userId: 'user-2' });
  });
});
