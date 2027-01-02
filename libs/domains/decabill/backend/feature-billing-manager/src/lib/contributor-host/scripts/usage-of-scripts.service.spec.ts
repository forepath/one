import { UsageOfScriptsService } from './usage-of-scripts.service';

describe('UsageOfScriptsService', () => {
  const plans = { assertNotReferencedByActivePlans: jest.fn() };
  const osImages = { assertActivePlansStillValid: jest.fn() };
  const service = new UsageOfScriptsService(plans as never, osImages as never);

  it('refuses while a plan offers the script', async () => {
    plans.assertNotReferencedByActivePlans.mockRejectedValue(new Error('referenced'));

    await expect(service.assertNotOffered('s-1')).rejects.toThrow('referenced');
    expect(plans.assertNotReferencedByActivePlans).toHaveBeenCalledWith('s-1');
  });

  it('checks only the plans with the script, with the new list of operating systems', async () => {
    await service.assertPlansStayOrderable('s-1', ['debian>=12']);

    const [affects, overrides] = osImages.assertActivePlansStillValid.mock.calls[0];
    const planWith = (scriptId: string) => ({
      providerConfigDefaults: { provisioningOptions: [{ type: 'custom', scriptId }] },
    });

    expect(affects(planWith('s-1'))).toBe(true);
    expect(affects(planWith('s-2'))).toBe(false);
    expect(overrides.scripts.get('s-1')).toEqual(['debian>=12']);
  });
});
