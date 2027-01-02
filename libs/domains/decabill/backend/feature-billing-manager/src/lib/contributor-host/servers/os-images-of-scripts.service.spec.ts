import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';

import { OsImagesOfScriptsService } from './os-images-of-scripts.service';

describe('OsImagesOfScriptsService', () => {
  const scripts = { findById: jest.fn() };
  const stacks = new IntegratedStackRegistryService();
  const service = new OsImagesOfScriptsService(scripts as never, stacks);

  stacks.register({
    key: 'acme-stack',
    displayName: 'Acme',
    compatibleOsImages: ['Ubuntu>=24.04'],
    legacyKeys: ['acme'],
  });

  it('knows stacks by their old key too', () => {
    expect(service.listForStack('acme-stack')).toEqual(['ubuntu>=24.04']);
    expect(service.listForStack('acme')).toEqual(['ubuntu>=24.04']);
    expect(service.listForStack('nope')).toEqual([]);
  });

  it('reads the list of a script', async () => {
    scripts.findById.mockResolvedValueOnce({ compatibleOsImages: ['DEBIAN-12'] }).mockResolvedValueOnce(null);

    await expect(service.listForScript('s-1')).resolves.toEqual(['debian-12']);
    await expect(service.listForScript('s-9')).resolves.toEqual([]);
  });
});
