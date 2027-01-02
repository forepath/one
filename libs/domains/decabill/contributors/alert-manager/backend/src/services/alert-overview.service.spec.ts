import { ALICE, BOB, ruleInput } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

describe('AlertOverviewService', () => {
  it('lists the predefined rules of active modules, locked', async () => {
    const { overviewService, rulesService } = setup();
    const { rules } = await overviewService.overview('sub-item-a', 'item-a', ALICE);

    expect(rules.map((rule) => [rule.origin, rule.originName, rule.name, rule.enabled])).toEqual([
      ['predefined', 'Alerts', 'High CPU', true],
      ['predefined', 'Example', 'Down', true],
    ]);

    const id = rules[0]?.id ?? '';

    await expect(rulesService.update('sub-item-a', 'item-a', id, ruleInput(), ALICE)).rejects.toMatchObject({
      status: 409,
    });
    await expect(rulesService.remove('sub-item-a', 'item-a', id, ALICE)).rejects.toMatchObject({ status: 409 });
  });

  it('draws lines for enabled threshold rules and none without the add-on or for others', async () => {
    const { addons, overviewService } = setup();

    await expect(overviewService.thresholds('sub-item-a', 'item-a', ALICE)).resolves.toMatchObject([{ threshold: 90 }]);
    await expect(overviewService.thresholds('sub-item-a', 'item-a', BOB)).resolves.toEqual([]);
    addons.splice(0, 1);
    await expect(overviewService.thresholds('sub-item-a', 'item-a', ALICE)).resolves.toEqual([]);
  });
});
