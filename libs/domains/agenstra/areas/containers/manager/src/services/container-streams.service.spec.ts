import { PassThrough } from 'stream';

import { NotFoundException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerStreamsService', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockExec: DockerDoubles['mockExec'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockExec } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('execCommandStream', () => {
    it('should stream demuxed stdout and stderr chunks', async () => {
      const containerId = 'test-container-id';

      mockContainer.inspect.mockResolvedValue({ Id: containerId });

      const hijacked = new PassThrough() as unknown as NodeJS.ReadWriteStream;

      mockExec.start = jest.fn().mockResolvedValue(hijacked);
      mockContainer.exec = jest.fn().mockResolvedValue(mockExec);

      let capturedStdout: PassThrough | null = null;
      let capturedStderr: PassThrough | null = null;

      mockContainer.modem.demuxStream = jest.fn((_stream: unknown, stdout: PassThrough, stderr: PassThrough) => {
        capturedStdout = stdout;
        capturedStderr = stderr;
      });

      const received: Array<{ stream: 'stdout' | 'stderr'; chunk: string }> = [];
      const iter = service.execCommandStream(containerId, 'echo hello', 'input');
      const consume = (async () => {
        for await (const item of iter) {
          received.push(item);
        }
      })();

      // Wait until demuxStream captured streams
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(capturedStdout).not.toBeNull();
      expect(capturedStderr).not.toBeNull();

      (capturedStdout as PassThrough | null)?.write(Buffer.from('out-1'));
      (capturedStderr as PassThrough | null)?.write(Buffer.from('err-1'));
      (capturedStdout as PassThrough | null)?.end();
      (capturedStderr as PassThrough | null)?.end();

      await consume;

      expect(received).toEqual(
        expect.arrayContaining([
          { stream: 'stdout', chunk: 'out-1' },
          { stream: 'stderr', chunk: 'err-1' },
        ]),
      );
      expect(mockContainer.exec).toHaveBeenCalled();
      expect(mockContainer.modem.demuxStream).toHaveBeenCalled();
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      const iter = service.execCommandStream('missing', 'echo hello');

      await expect(
        (async () => {
          for await (const _item of iter) {
            // no-op
          }
        })(),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
