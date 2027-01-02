import { Logger, NotFoundException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerCommandService', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockDocker: DockerDoubles['mockDocker'];
  let mockExec: DockerDoubles['mockExec'];
  let mockStream: DockerDoubles['mockStream'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockDocker, mockExec, mockStream } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('sendCommandToContainer', () => {
    const containerId = 'test-container-id';
    const frame = (type: number, text: string): Buffer => {
      const payload = Buffer.from(text);
      const header = Buffer.alloc(8);

      header[0] = type;
      header.writeUInt32BE(payload.length, 4);

      return Buffer.concat([header, payload]);
    };

    beforeEach(() => {
      // Reset stream mock for each test
      const dataChunks: Buffer[] = [];

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          // Simulate data collection
          const testData = Buffer.from('test output\n');

          dataChunks.push(testData);
          setTimeout(() => callback(testData), 5);
        } else if (event === 'end' || event === 'close') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });

    it('should execute a command without input and return output', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const outputData = frame(1, 'test output');

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(outputData), 5);
        } else if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      const result = await service.sendCommandToContainer(containerId, 'ls');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
      expect(mockExec.start).toHaveBeenCalledWith({
        hijack: true,
        stdin: true,
      });
      expect(mockStream.write).not.toHaveBeenCalled();
      expect(mockStream.end).toHaveBeenCalled();
      expect(result).toBe('test output');
    });

    it('should fail and drop the stream once the output exceeds the cap', async () => {
      mockContainer.inspect.mockResolvedValue({});
      (mockStream as any).destroy = jest.fn();

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(1, 'x'.repeat(64))), 5);
          setTimeout(() => callback(frame(1, 'y'.repeat(64))), 6);
        } else if (event === 'end') {
          setTimeout(() => callback(), 20);
        }

        return mockStream;
      });

      await expect(
        service.sendCommandToContainer(containerId, 'cat big', undefined, false, { maxOutputBytes: 100 }),
      ).rejects.toThrow('Command output exceeded the limit of 100 bytes');
      expect((mockStream as any).destroy).toHaveBeenCalled();
      delete (mockStream as any).destroy;
    });

    it('should time out with the per-call timeout without echoing output', async () => {
      mockContainer.inspect.mockResolvedValue({});

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(1, 'secret-ish output')), 1);
        }

        return mockStream;
      });

      const error = await service
        .sendCommandToContainer(containerId, 'sleep 100', undefined, false, { timeoutMs: 20 })
        .catch((e: Error) => e);

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('Command timed out after 20 ms');
    });

    it('should never debug-log the command arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const debugSpy = jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(1, 'ok')), 1);
        } else if (event === 'end') {
          setTimeout(() => callback(), 2);
        }

        return mockStream;
      });

      await service.sendCommandToContainer(containerId, ['sh', '-c', "printf '%s' SECRETKEYMATERIAL | base64 -d"]);

      const logged = debugSpy.mock.calls.map((call) => String(call[0])).join('\n');

      expect(logged).toContain('sh (2 args)');
      expect(logged).not.toContain('SECRETKEYMATERIAL');
      debugSpy.mockRestore();
    });

    describe('output whitespace', () => {
      const runWithOutput = async (text: string, options?: { preserveLeadingWhitespace?: boolean }) => {
        mockContainer.inspect.mockResolvedValue({});
        const outputData = frame(1, text);

        mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
          if (event === 'data') {
            setTimeout(() => callback(outputData), 5);
          } else if (event === 'end') {
            setTimeout(() => callback(), 10);
          }

          return mockStream;
        });

        return service.sendCommandToContainer(containerId, 'git status --porcelain', undefined, false, options);
      };

      it('trims the output on both sides by default', async () => {
        await expect(runWithOutput(' M src/a.ts\n?? b.ts\n')).resolves.toBe('M src/a.ts\n?? b.ts');
      });

      // Porcelain status codes start with a space for unstaged changes (" M file").
      it('keeps leading whitespace when asked to', async () => {
        await expect(runWithOutput(' M src/a.ts\n?? b.ts\n', { preserveLeadingWhitespace: true })).resolves.toBe(
          ' M src/a.ts\n?? b.ts',
        );
      });
    });

    it('appends explicit env entries (e.g. a fixed root PATH) to the exec environment', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      await service.sendCommandToContainer(containerId, ['mkdir', '-p', '/opt/x'], undefined, false, {
        user: '0',
        env: ['PATH=/usr/sbin:/usr/bin:/sbin:/bin'],
      });

      expect(mockContainer.exec).toHaveBeenCalledWith(
        expect.objectContaining({
          Cmd: ['mkdir', '-p', '/opt/x'],
          User: '0',
          Env: ['PATH=/usr/sbin:/usr/bin:/sbin:/bin'],
        }),
      );
    });

    it.each(['end', 'close', 'error'])(
      'decodes split 8-byte frames on %s without leaking payload lengths',
      async (completion) => {
        mockContainer.inspect.mockResolvedValue({});
        const listing = '.\n..\nagenstra\ndecabill\nforepath\nshared\n';
        const bytes = Buffer.concat([frame(1, listing), frame(2, 'diagnostic\n')]);

        mockStream.on = jest.fn((event: string, callback: (value?: Buffer | Error) => void) => {
          if (event === 'data') {
            setTimeout(() => {
              callback(bytes.subarray(0, 3));
              callback(bytes.subarray(3, 15));
              callback(bytes.subarray(15));
            }, 5);
          } else if (event === completion) {
            setTimeout(
              () => callback(completion === 'error' ? Object.assign(new Error('EPIPE'), { code: 'EPIPE' }) : undefined),
              10,
            );
          }

          return mockStream;
        });

        expect(await service.sendCommandToContainer(containerId, ['ls', '/app/apps'])).toBe(`${listing}diagnostic`);
      },
    );

    it('checks nonzero exec exit codes using decoded stderr', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockExec.inspect.mockResolvedValue({ ExitCode: 2 });
      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(2, 'ls: Permission denied\n')), 5);
        } else if (event === 'end' || event === 'close') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      await expect(service.sendCommandToContainer(containerId, ['ls', '/app/apps'], undefined, true)).rejects.toThrow(
        'ls: Permission denied',
      );
    });

    it('rejects a truncated frame rather than returning corrupt filesystem output', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const bytes = frame(1, 'apps\n');

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(bytes.subarray(0, bytes.length - 1)), 5);
        } else if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow(
        'Incomplete Docker exec output frame',
      );
    });

    it('should execute a command with arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls -la /tmp');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la', '/tmp'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should send string input as keystrokes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', 'echo hello');

      expect(mockStream.write).toHaveBeenCalledWith('echo hello\n');
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should send array of strings as multiple keystrokes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', ['cd /tmp', 'ls -la']);

      expect(mockStream.write).toHaveBeenCalledWith('cd /tmp\n');
      expect(mockStream.write).toHaveBeenCalledWith('ls -la\n');
      expect(mockStream.write).toHaveBeenCalledTimes(2);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should split multi-line string input into separate lines', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', '/plan\n\ntest message');

      expect(mockStream.write).toHaveBeenCalledWith('/plan\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledWith('test message\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle multi-line string with Windows line endings', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', 'line1\r\nline2\r\nline3');

      expect(mockStream.write).toHaveBeenCalledWith('line1\n');
      expect(mockStream.write).toHaveBeenCalledWith('line2\n');
      expect(mockStream.write).toHaveBeenCalledWith('line3\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle string ending with newline (creates empty last line)', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', 'echo hello\n');

      // When split, 'echo hello\n' becomes ['echo hello', '']
      // Each line gets a newline appended
      expect(mockStream.write).toHaveBeenCalledWith('echo hello\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledTimes(2);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should convert literal \\n strings to actual newlines and split', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Test literal \n (backslash + n) that might come over websocket
      await service.sendCommandToContainer(containerId, 'bash', '/plan\\n\\ntest message');

      // Should convert \\n to \n, then split
      expect(mockStream.write).toHaveBeenCalledWith('/plan\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledWith('test message\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle array with literal \\n strings', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Test array with literal \n strings
      await service.sendCommandToContainer(containerId, 'bash', ['line1\\nmore', 'line2']);

      // Should convert \\n to \n in each array element, then split each element
      expect(mockStream.write).toHaveBeenCalledWith('line1\n');
      expect(mockStream.write).toHaveBeenCalledWith('more\n');
      expect(mockStream.write).toHaveBeenCalledWith('line2\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle mixed literal \\n and actual newlines', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Test mix of literal \n and actual newlines
      await service.sendCommandToContainer(containerId, 'bash', '/plan\\n\nactual newline');

      // Should convert \\n to \n, then split by both
      expect(mockStream.write).toHaveBeenCalledWith('/plan\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledWith('actual newline\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle empty input array', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', []);

      expect(mockStream.write).not.toHaveBeenCalled();
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle container inspection errors', async () => {
      const error = new Error('Docker daemon error') as any;

      error.statusCode = 500;
      mockContainer.inspect.mockRejectedValue(error);

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Docker daemon error');
    });

    it('should handle exec creation errors', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockContainer.exec.mockRejectedValue(new Error('Exec creation failed'));

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Exec creation failed');
    });

    it('should handle stream start errors', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockExec.start.mockRejectedValue(new Error('Stream start failed'));

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Stream start failed');
    });

    it('should ignore EPIPE errors when closing stream and return output', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const outputData = frame(1, 'test output');
      const handlers: { [key: string]: Array<(arg?: unknown) => void> } = {};

      mockStream.on = jest.fn((event: string, callback: (error?: unknown, chunk?: Buffer) => void) => {
        if (!handlers[event]) {
          handlers[event] = [];
        }

        handlers[event].push(callback as (arg?: unknown) => void);

        // Simulate data event immediately if it's the data handler
        if (event === 'data') {
          setTimeout(() => {
            handlers['data']?.forEach((cb) => cb(outputData));
          }, 5);
        }

        // Simulate error event after data
        if (event === 'error') {
          setTimeout(() => {
            const error = new Error('EPIPE') as any;

            error.code = 'EPIPE';
            handlers['error']?.forEach((cb) => cb(error));
          }, 15);
        }

        // Simulate end event
        if (event === 'end') {
          setTimeout(() => {
            handlers['end']?.forEach((cb) => cb());
          }, 20);
        }

        // Simulate close event
        if (event === 'close') {
          setTimeout(() => {
            handlers['close']?.forEach((cb) => cb());
          }, 25);
        }

        return mockStream;
      });

      const result = await service.sendCommandToContainer(containerId, 'ls');

      expect(result).toBeTruthy();
      expect(result).toContain('test output');
    });

    it('should propagate non-EPIPE stream errors', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const streamError = new Error('Stream error') as any;

      streamError.code = 'ECONNREFUSED';
      mockStream.on = jest.fn((event: string, callback: (error?: unknown) => void) => {
        if (event === 'error') {
          setTimeout(() => callback(streamError), 10);
        }

        return mockStream;
      });

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Stream error');
    });

    it('should call getContainer with correct containerId', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls');

      expect(mockDocker.getContainer).toHaveBeenCalledWith(containerId);
    });
  });
});
