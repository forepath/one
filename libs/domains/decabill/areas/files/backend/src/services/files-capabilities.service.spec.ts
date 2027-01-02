import { FilesCapabilitiesService } from './files-capabilities.service';

describe('FilesCapabilitiesService', () => {
  it.each([true, false])('tells that signing is switched on: %s', (enabled) => {
    const service = new FilesCapabilitiesService({ isSigningEnabled: () => enabled } as never);

    expect(service.listCapabilities()).toEqual({ fileSigningEnabled: enabled });
  });
});
