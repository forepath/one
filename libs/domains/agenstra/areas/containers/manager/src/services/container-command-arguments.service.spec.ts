import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerCommandService: arguments of a command', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockStream: DockerDoubles['mockStream'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockStream } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('sendCommandToContainer', () => {
    const containerId = 'test-container-id';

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

    it('should handle commands with multiple spaces', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls    -la   /tmp');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la', '/tmp'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle commands with leading/trailing whitespace', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, '  ls -la  ');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle single-quoted arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, "git clone 'https://example.com/repo' /app");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['git', 'clone', 'https://example.com/repo', '/app'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle double-quoted arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'echo "hello world"');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'hello world'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle escaped spaces', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls -la /tmp\\ with\\ spaces');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la', '/tmp with spaces'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle mixed single and double quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'echo \'single\' "double" mixed');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'single', 'double', 'mixed'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle escaped quotes inside double quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'echo "he said \\"hello\\""');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'he said "hello"'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle single quotes with spaces inside', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, "git commit -m 'my commit message with spaces'");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['git', 'commit', '-m', 'my commit message with spaces'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should pass argv arrays through without re-parsing', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, ['sh', '-c', "cd '/app' && git add -- 'src/my file.ts'"]);

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', "cd '/app' && git add -- 'src/my file.ts'"],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle complex command with quotes and escaped characters', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // In single quotes, backslashes are literal, so 'key=value\ with\ spaces' stays as-is
      // For interpreted escapes, use double quotes or no quotes
      await service.sendCommandToContainer(
        containerId,
        'curl -X POST "https://api.example.com" -d "key=value\\ with\\ spaces"',
      );

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['curl', '-X', 'POST', 'https://api.example.com', '-d', 'key=value with spaces'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle the original issue: git clone with single-quoted URL', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, "git clone 'https://url' /app");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['git', 'clone', 'https://url', '/app'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should preserve backslashes literally inside single quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Single quotes preserve everything literally, including backslashes
      await service.sendCommandToContainer(containerId, "echo 'path\\with\\backslashes'");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'path\\with\\backslashes'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });
  });
});
