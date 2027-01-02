import { NotFoundException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerLogsService', () => {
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

  describe('getContainerLogs', () => {
    const containerId = 'test-container-id';

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      const logsGenerator = service.getContainerLogs(containerId);

      await expect(async () => {
        for await (const _ of logsGenerator) {
          // Consume the generator to trigger the error
        }
      }).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });

    it('should yield historical logs first', async () => {
      const historicalLogs = Buffer.from('line1\nline2\nline3\n');

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs
        .mockResolvedValueOnce(historicalLogs) // Historical logs
        .mockResolvedValueOnce(Buffer.from('')); // Live logs (empty buffer)

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toEqual(['line1', 'line2', 'line3']);
      expect(mockContainer.logs).toHaveBeenCalledTimes(2);
      expect(mockContainer.logs).toHaveBeenNthCalledWith(1, {
        stdout: true,
        stderr: true,
        tail: 100,
        timestamps: false,
      });
    });

    it('should yield live logs after historical logs', async () => {
      const historicalLogs = Buffer.from('historical1\nhistorical2\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('live1\nlive2\n');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toEqual(['historical1', 'historical2', 'live1', 'live2']);
      expect(mockContainer.logs).toHaveBeenNthCalledWith(2, {
        stdout: true,
        stderr: true,
        follow: true,
        tail: 0,
        timestamps: false,
      });
    });

    it('should handle live logs as a stream', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('live1\nlive2\n');
          yield Buffer.from('live3\n');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toContain('historical');
      expect(logs).toContain('live1');
      expect(logs).toContain('live2');
      expect(logs).toContain('live3');
    });

    it('should filter out empty lines', async () => {
      const historicalLogs = Buffer.from('line1\n\nline2\n   \nline3\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          // Empty stream
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toEqual(['line1', 'line2', 'line3']);
    });

    it('should handle incomplete lines in stream chunks', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('line1\nline2');
          yield Buffer.from('_continued\nline3\n');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toContain('historical');
      expect(logs).toContain('line1');
      expect(logs).toContain('line2_continued');
      expect(logs).toContain('line3');
    });

    it('should handle stream errors gracefully', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('line1\n');
          const error = new Error('Stream error') as any;

          error.code = 'ECONNRESET';
          throw error;
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      // Should have yielded historical logs and line1 before stream error
      expect(logs).toContain('historical');
      expect(logs).toContain('line1');
    });

    it('should propagate non-connection errors from stream', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('line1\n');
          throw new Error('Critical error');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logsGenerator = service.getContainerLogs(containerId);

      await expect(async () => {
        for await (const _ of logsGenerator) {
          // Consume the generator
        }
      }).rejects.toThrow('Critical error');
    });

    it('should handle container inspection errors', async () => {
      const error = new Error('Docker daemon error') as any;

      error.statusCode = 500;
      mockContainer.inspect.mockRejectedValue(error);

      const logsGenerator = service.getContainerLogs(containerId);

      await expect(async () => {
        for await (const _ of logsGenerator) {
          // Consume the generator to trigger the error
        }
      }).rejects.toThrow('Docker daemon error');
    });

    it('should call getContainer with correct containerId', async () => {
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          // Empty stream
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(Buffer.from('')).mockReturnValueOnce(mockStream as any);

      const logsGenerator = service.getContainerLogs(containerId);

      for await (const _ of logsGenerator) {
        // Consume the generator
      }

      expect(mockDocker.getContainer).toHaveBeenCalledWith(containerId);
    });
  });
});
