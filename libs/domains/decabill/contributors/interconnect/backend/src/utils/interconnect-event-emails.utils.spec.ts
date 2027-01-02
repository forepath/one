import { toEmailDetails } from './interconnect-event-emails.utils';

it('interconnect-event-emails.utils names both networks, or only the own one', () => {
  expect(toEmailDetails('u1', { networkName: 'office', peerNetworkName: 'partner' })).toEqual({
    userId: 'u1',
    context: { networkName: 'office', peerNetworkName: 'partner' },
  });
  expect(toEmailDetails('u1', { networkName: 'office' } as never)).toEqual({
    userId: 'u1',
    context: { networkName: 'office' },
  });
});
