import { defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';
import { event, eventKey, RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { Logger } from '@nestjs/common';
import { IsString } from 'class-validator';

import { ContributorEventsService } from './contributor-events.service';

class FoundPayload {
  @IsString()
  itemId!: string;
}

const EMAIL = { template: 'acme-found', routing: 'service', html: '', text: '', messages: {} };
const FOUND = event('acme_scan.found', { payload: FoundPayload, scope: 'acme:read', webhook: true, email: EMAIL });
const LOST = event('acme_scan.lost', {
  payload: FoundPayload,
  scope: 'acme:read',
  webhook: true,
  notice: {
    audience: 'customer',
    severity: 'warning',
    params: ['itemId'],
    resolveKey: eventKey('acme_scan.lost', 'itemId'),
  },
});
const ACME = defineDecabillContributor({
  key: 'acme',
  family: 'addon',
  displayName: 'Acme',
  apiVersion: 1,
  events: [FOUND, LOST],
});

describe('ContributorEventsService', () => {
  const publisher = { publish: jest.fn() };
  const emails = { send: jest.fn() };
  const relay = { resolve: jest.fn() };
  const service = new ContributorEventsService(
    new RegistrationSet([ACME], { accepts: [] }),
    publisher as never,
    emails as never,
    relay as never,
  );
  const email = { subscription: { userId: 'u1', number: 'S-1' }, planName: 'Plan', context: {} };

  beforeEach(() => {
    jest.clearAllMocks();
    emails.send.mockResolvedValue(undefined);
  });

  it('sends only the fields that the event declares', () => {
    service.publish('acme_scan.found', { itemId: 'i1', path: '/secret' }, 'u1');
    expect(publisher.publish).toHaveBeenCalledWith('acme_scan.found', { itemId: 'i1' }, 'u1');
    expect(emails.send).not.toHaveBeenCalled();
  });

  it('sends the email with the event', () => {
    service.publish('acme_scan.found', { itemId: 'i1' }, 'u1', email);
    expect(emails.send).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'acme_scan.found',
        userId: 'u1',
        routing: 'service',
        templateKey: 'acme-found',
      }),
    );
    expect(emails.send.mock.calls[0][0].context({})).toEqual({ planName: 'Plan', subscriptionNumber: 'S-1' });
  });

  it('writes dates in the language of the customer', () => {
    service.publish('acme_scan.found', { itemId: 'i1' }, 'u1', { userId: 'u2', context: { at: new Date(), ok: true } });

    const [{ userId, context }] = emails.send.mock.calls[0];

    expect(userId).toBe('u2');
    expect(context({ date: () => '01.08.2026' })).toEqual({ at: '01.08.2026', ok: true });
  });

  it('reports a wrong field, and sends the event anyway', () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    service.publish('acme_scan.found', { itemId: 5 });
    expect(error).toHaveBeenCalledWith(expect.stringContaining('itemId'));
    expect(publisher.publish).toHaveBeenCalledWith('acme_scan.found', { itemId: 5 }, undefined);
  });

  it('goes on when the email fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    emails.send.mockRejectedValue(new Error('no queue'));
    service.publish('acme_scan.found', { itemId: 'i1' }, 'u1', email);
    await new Promise(process.nextTick);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no queue'));
  });

  it('passes events of Decabill on as they are', () => {
    service.publish('offer.archived', { id: 'o1' });
    expect(publisher.publish).toHaveBeenCalledWith('offer.archived', { id: 'o1' }, undefined);
  });

  it('ends the messages about a problem without an event', async () => {
    await service.resolve('acme_scan.lost', { itemId: 'i1' });
    expect(relay.resolve).toHaveBeenCalledWith('default', 'acme_scan.lost:i1');
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('has nothing to end for events without a problem or an id', async () => {
    await service.resolve('acme_scan.found', { itemId: 'i1' });
    await service.resolve('acme_scan.lost', {});
    expect(relay.resolve).not.toHaveBeenCalled();
  });
});
