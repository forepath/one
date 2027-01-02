import { ChildAddonsOfScriptsService } from './child-addons-of-scripts.service';

describe('ChildAddonsOfScriptsService', () => {
  const lists = { childAddonIds: ['a-1'], mandatoryChildAddonIds: [] };
  const links = [{ addonId: 'a-1', mandatory: true, declared: true }];
  const children = {
    validateChildAddonLists: jest.fn().mockResolvedValue(lists),
    declaredChildLinksForScript: jest.fn().mockResolvedValue(links),
    declaredChildLinksForIntegratedStack: jest.fn().mockResolvedValue(links),
  };
  const service = new ChildAddonsOfScriptsService(children as never);

  it('checks the lists without a parent add-on', async () => {
    await expect(service.validate(['a-1'], [])).resolves.toBe(lists);
    expect(children.validateChildAddonLists).toHaveBeenCalledWith(null, ['a-1'], []);
  });

  it('lists what scripts and stacks declare', async () => {
    await expect(service.listDeclaredForScript('my-app')).resolves.toBe(links);
    await expect(service.listDeclaredForStack('acme')).resolves.toBe(links);
    expect(children.declaredChildLinksForScript).toHaveBeenCalledWith({ key: 'my-app' });
    expect(children.declaredChildLinksForIntegratedStack).toHaveBeenCalledWith('acme');
  });
});
