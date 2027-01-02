import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerEnvironmentService', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('getContainerEnvironmentMap', () => {
    it('returns parsed environment variables as key-value map', async () => {
      mockContainer.inspect.mockResolvedValue({
        Config: {
          Env: ['FOO=bar', 'COMPLEX=a=b=c'],
        },
      });

      const result = await service.getContainerEnvironmentMap('test-container-id');

      expect(result).toEqual({ FOO: 'bar', COMPLEX: 'a=b=c' });
    });
  });
});
