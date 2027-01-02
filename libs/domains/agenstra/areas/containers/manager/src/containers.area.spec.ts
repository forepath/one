import { HOST_ISOLATION } from '@agenstra/containers-api';
import { CONTAINER_FILES, CONTAINER_IMAGES, CONTAINERS } from '@forepath/agenstra/backend/util-contributor-host';

import { CONTAINERS_SETTINGS } from './constants/containers.settings';
import containers from './containers.area';
import { ContainerFilesService } from './services/container-files.service';
import { ContainerImagesService } from './services/container-images.service';
import { IsolationCapabilitiesService } from './services/isolation-capabilities.service';
import { createContainersModule } from './testing/container-services.testing';

describe('area containers', () => {
  it('offers its services without a second instance, because they remember things', async () => {
    const moduleRef = await createContainersModule({});

    expect(moduleRef.get(HOST_ISOLATION)).toBe(moduleRef.get(IsolationCapabilitiesService));
    expect(moduleRef.get(CONTAINER_FILES)).toBe(moduleRef.get(ContainerFilesService));
    expect(moduleRef.get(CONTAINER_IMAGES)).toBe(moduleRef.get(ContainerImagesService));
    expect(moduleRef.get(CONTAINERS)).toBeDefined();
  });

  it('has no service twice', () => {
    const services = [...(containers.providers ?? []), ...(containers.provides ?? []).map((api) => api.implementation)];

    expect(new Set(services).size).toBe(services.length);
  });

  it('shows none of its settings on a settings page', () => {
    expect(CONTAINERS_SETTINGS.definitions).toEqual([]);
  });
});
