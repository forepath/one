import { PassThrough } from 'stream';

import { BadRequestException, NotFoundException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerFilesService', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockExec: DockerDoubles['mockExec'];
  let mockStream: DockerDoubles['mockStream'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockExec, mockStream } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('readFileFromContainer', () => {
    const containerId = 'test-container-id';
    const filePath = '/app/test-file.txt';

    beforeEach(() => {
      // Reset stream mock for each test
      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          setTimeout(() => callback(), 10);
        } else if (event === 'close') {
          setTimeout(() => callback(), 15);
        }

        return mockStream;
      });

      // Mock demuxStream to write to PassThrough streams
      mockContainer.modem.demuxStream = jest.fn((stream, stdout, stderr) => {
        // Simulate data being written to stdout
        setTimeout(() => {
          stdout.write(Buffer.from('file content'));
          stdout.end();
          stderr.end();
        }, 5);
      });
    });

    it('should read file content successfully', async () => {
      mockContainer.inspect.mockResolvedValue({});

      const result = await service.readFileFromContainer(containerId, filePath);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', expect.stringContaining(`cat '${filePath.replace(/'/g, "'\\''")}'`)],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
      expect(mockExec.start).toHaveBeenCalledWith({
        hijack: true,
        stdin: false,
      });
      expect(mockContainer.modem.demuxStream).toHaveBeenCalled();
      expect(result).toBe('file content');
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.readFileFromContainer(containerId, filePath)).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });

    it('should handle file not found error from stderr', async () => {
      mockContainer.inspect.mockResolvedValue({});
      let endCallback: (() => void) | undefined;
      let closeCallback: (() => void) | undefined;

      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          endCallback = callback;
        } else if (event === 'close') {
          closeCallback = callback;
        }

        return mockStream;
      });
      mockContainer.modem.demuxStream = jest.fn((stream, stdout, stderr) => {
        setTimeout(() => {
          stderr.write(Buffer.from('cat: /app/nonexistent.txt: No such file or directory'));
          stdout.end();
          stderr.end();

          if (endCallback) {
            endCallback();
          }

          if (closeCallback) {
            closeCallback();
          }
        }, 5);
      });

      await expect(service.readFileFromContainer(containerId, '/app/nonexistent.txt')).rejects.toThrow(
        /File not found/,
      );
    });

    it('should handle stderr output that is not an error', async () => {
      mockContainer.inspect.mockResolvedValue({});
      let endCallback: (() => void) | undefined;

      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          endCallback = callback;
        } else if (event === 'close') {
          setTimeout(() => callback(), 15);
        }

        return mockStream;
      });
      mockContainer.modem.demuxStream = jest.fn((stream, stdout, stderr) => {
        // Small delay to ensure event handlers are set up
        setTimeout(() => {
          // Write data to PassThrough streams (emits 'data' events synchronously)
          stdout.write(Buffer.from('file content'));
          stderr.write(Buffer.from('warning: some warning message'));
          // Use setImmediate to ensure data event handlers have processed before ending streams
          setImmediate(() => {
            // End the PassThrough streams after data has been processed
            stdout.end();
            stderr.end();
            // Trigger stream 'end' event after streams are ended
            setImmediate(() => {
              if (endCallback) {
                endCallback();
              }
            });
          });
        }, 5);
      });

      const result = await service.readFileFromContainer(containerId, filePath);

      // Should still return stdout content even if there's stderr
      expect(result).toBe('file content');
    });

    it('should escape file path with single quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const pathWithQuotes = "/app/file with 'quotes'.txt";

      await service.readFileFromContainer(containerId, pathWithQuotes);

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', expect.stringContaining("cat '/app/file with '\\''quotes'\\''.txt'")],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
    });
  });

  describe('readFileBytesFromContainer', () => {
    const containerId = 'test-container-id';
    const filePath = '/app/image.png';

    function mockExecOutput(stdoutChunks: Buffer[], stderrText = ''): void {
      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });
      mockContainer.modem.demuxStream = jest.fn((_stream, stdout: PassThrough, stderr: PassThrough) => {
        setTimeout(() => {
          for (const chunk of stdoutChunks) {
            stdout.write(chunk);
          }

          if (stderrText) {
            stderr.write(Buffer.from(stderrText));
          }
        }, 5);
      });
    }

    beforeEach(() => {
      mockContainer.inspect.mockResolvedValue({});
    });

    it('reads binary bytes via cat argv as the requested non-root user', async () => {
      const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x0d, 0x0a]);

      mockExecOutput([bytes.subarray(0, 3), bytes.subarray(3)]);

      const result = await service.readFileBytesFromContainer(containerId, filePath, {
        user: 'agenstra',
        maxBytes: 1024,
      });

      expect(result.equals(bytes)).toBe(true);
      expect(mockContainer.exec).toHaveBeenCalledWith(
        expect.objectContaining({
          Cmd: ['sh', '-c', expect.stringContaining('exec cat -- "$1"'), 'sh', filePath],
          AttachStdin: false,
          User: 'agenstra',
        }),
      );
      expect(mockContainer.getArchive).not.toHaveBeenCalled();
    });

    it('maps a missing file to NotFoundException', async () => {
      mockExecOutput([], `cat: ${filePath}: No such file or directory`);
      mockExec.inspect.mockResolvedValueOnce({ ExitCode: 1 });

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('surfaces other non-zero exits (e.g. permission denied) as errors', async () => {
      mockExecOutput([], `cat: ${filePath}: Permission denied`);
      mockExec.inspect.mockResolvedValueOnce({ ExitCode: 1 });

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 }),
      ).rejects.toThrow(/Permission denied/);
    });

    it('waits for the exec exit code instead of treating a pending exit as success', async () => {
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
      mockExecOutput([], `cat: ${filePath}: Permission denied`);
      mockExec.inspect
        .mockResolvedValueOnce({ Running: true, ExitCode: null })
        .mockResolvedValueOnce({ Running: false, ExitCode: 1 });

      const pending = service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 });
      const assertion = expect(pending).rejects.toThrow(/Permission denied/);

      await jest.advanceTimersByTimeAsync(500);
      await assertion;
      expect(mockExec.inspect).toHaveBeenCalledTimes(2);
      jest.useRealTimers();
    });

    it('aborts when the file exceeds maxBytes', async () => {
      mockExecOutput([Buffer.alloc(6), Buffer.alloc(6)]);

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 10 }),
      ).rejects.toThrow(BadRequestException);
      expect((mockStream as NodeJS.ReadWriteStream & { destroy: jest.Mock }).destroy).toHaveBeenCalled();
    });

    it('throws NotFoundException when the container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 }),
      ).rejects.toThrow(NotFoundException);
      expect(mockContainer.exec).not.toHaveBeenCalled();
    });
  });
});
