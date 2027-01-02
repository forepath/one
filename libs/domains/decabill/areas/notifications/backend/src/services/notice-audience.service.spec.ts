import { NoticeAudienceService } from './notice-audience.service';

describe('NoticeAudienceService', () => {
  const findProfile = jest.fn();
  const service = new NoticeAudienceService({ findProfile } as never);

  it('tells the customer and interested staff', async () => {
    findProfile.mockResolvedValue({ id: 'p1' });

    await expect(service.customerRooms('u1')).resolves.toEqual(['profile:p1', 'staff:customer-events']);
  });

  it('tells the account when there is no profile or it cannot be read', async () => {
    findProfile.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('down'));

    await expect(service.customerRooms('u1')).resolves.toEqual(['user:u1', 'staff:customer-events']);
    await expect(service.customerRooms('u1')).resolves.toEqual(['user:u1', 'staff:customer-events']);
  });

  it('only tells staff without a customer', async () => {
    await expect(service.customerRooms(null)).resolves.toEqual(['staff:customer-events']);
  });
});
