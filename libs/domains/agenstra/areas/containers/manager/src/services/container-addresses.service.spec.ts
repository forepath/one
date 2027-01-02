import { PassThrough } from 'stream';

import { NotFoundException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerAddressesService', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockDocker: DockerDoubles['mockDocker'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockDocker } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('getContainerHomeDirectory', () => {
    const containerId = 'test-container-id';

    /**
     * Writes the exec output synchronously so it is buffered before the service attaches its listener and is
     * delivered on the next tick, always ahead of the mock stream's 10 ms `end`. A delayed write would race that
     * timer and intermittently resolve with empty output under load.
     */
    function mockHomeOutput(output: string): void {
      mockContainer.modem.demuxStream = jest.fn((_stream, stdout: PassThrough) => {
        stdout.write(Buffer.from(output));
        stdout.end();
      });
    }

    beforeEach(() => {
      mockContainer.inspect.mockResolvedValue({});
      mockHomeOutput('');
    });

    it('should return trimmed HOME from container exec output', async () => {
      mockHomeOutput('  /custom/home  ');

      const home = await service.getContainerHomeDirectory(containerId);

      expect(home).toBe('/custom/home');
      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', 'printf %s "${HOME:-/home/agenstra}"'],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
    });

    it('should fall back to /home/agenstra when exec output is empty', async () => {
      mockHomeOutput('   ');

      const home = await service.getContainerHomeDirectory(containerId);

      expect(home).toBe('/home/agenstra');
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.getContainerHomeDirectory(containerId)).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });
  });

  describe('resolveContainerHttpBaseUrl', () => {
    const containerId = 'container-http-1';

    beforeEach(() => {
      mockDocker.getContainer.mockReturnValue(mockContainer as any);
    });

    it('prefers AGENT_DOCKER_NETWORK IP over other networks and published ports', async () => {
      process.env.AGENT_DOCKER_NETWORK = 'agent-manager-network';
      mockContainer.inspect.mockResolvedValue({
        NetworkSettings: {
          Ports: {
            '4096/tcp': [{ HostIp: '127.0.0.1', HostPort: '32768' }],
          },
          Networks: {
            'vnc-private': { IPAddress: '10.0.0.5' },
            'agent-manager-network': { IPAddress: '172.28.0.3' },
          },
        },
      });

      await expect(service.resolveContainerHttpBaseUrl(containerId, 4096)).resolves.toBe('http://172.28.0.3:4096');
    });

    it('uses published host port when AGENT_DOCKER_NETWORK is unset', async () => {
      delete process.env.AGENT_DOCKER_NETWORK;
      process.env.DOCKER_HOST_GATEWAY = 'host.docker.internal';
      mockContainer.inspect.mockResolvedValue({
        NetworkSettings: {
          Ports: {
            '4096/tcp': [{ HostIp: '127.0.0.1', HostPort: '32768' }],
          },
          Networks: {
            bridge: { IPAddress: '172.17.0.2' },
          },
        },
      });

      await expect(service.resolveContainerHttpBaseUrl(containerId, 4096)).resolves.toBe(
        'http://host.docker.internal:32768',
      );
    });

    it('falls back to any network IP when preferred network has no address', async () => {
      process.env.AGENT_DOCKER_NETWORK = 'agent-manager-network';
      mockContainer.inspect.mockResolvedValue({
        NetworkSettings: {
          Ports: {},
          Networks: {
            'agent-manager-network': { IPAddress: '' },
            bridge: { IPAddress: '172.17.0.9' },
          },
        },
      });

      await expect(service.resolveContainerHttpBaseUrl(containerId, 4096)).resolves.toBe('http://172.17.0.9:4096');
    });
  });
});
