import { IntegratedStacksController } from './integrated-stacks.controller';

describe('IntegratedStacksController', () => {
  const view = { key: 'acme-stack', childAddonIds: ['a-1'], mandatoryChildAddonIds: [] };
  const stackSettings = {
    list: jest.fn().mockResolvedValue([view]),
    updateChildAddons: jest.fn().mockResolvedValue(view),
    findScript: jest.fn(),
  };
  const events = { publishScript: jest.fn() };
  const controller = new IntegratedStacksController(stackSettings as never, events as never);

  beforeEach(() => jest.clearAllMocks());

  it('lists the stacks with their child add-ons', async () => {
    await expect(controller.list()).resolves.toEqual([view]);
  });

  it('saves the child add-ons and reports the change of the script of the stack', async () => {
    const script = { id: 's-1' };

    stackSettings.findScript.mockResolvedValue(script);

    await expect(controller.updateChildAddons('acme-stack', { childAddonIds: ['a-1'] } as never)).resolves.toBe(view);
    expect(stackSettings.updateChildAddons).toHaveBeenCalledWith('acme-stack', ['a-1'], []);
    expect(events.publishScript).toHaveBeenCalledWith('script.updated', script);
  });

  it('asks for an empty key when the key is invalid, and reports nothing without a script', async () => {
    stackSettings.findScript.mockResolvedValue(null);

    await controller.updateChildAddons('../secret', {} as never);

    expect(stackSettings.updateChildAddons).toHaveBeenCalledWith('', [], []);
    expect(events.publishScript).not.toHaveBeenCalled();
  });
});
