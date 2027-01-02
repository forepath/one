import { ProfileContributionSourceService } from './profile-contribution-source.service';

describe('ProfileContributionSourceService', () => {
  it('asks invoices first, because their reason is the first that a refused deletion names', () => {
    const parts = Array.from({ length: 14 }, (_, index) => ({ index }));
    const service = new ProfileContributionSourceService(
      ...(parts as unknown as ConstructorParameters<typeof ProfileContributionSourceService>),
    );

    expect(service.listContributions()).toEqual(parts);
  });
});
