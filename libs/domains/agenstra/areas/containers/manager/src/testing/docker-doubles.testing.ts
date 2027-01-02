import type Docker = require('dockerode');

export interface DockerDoubles {
  mockDocker: jest.Mocked<Docker>;
  mockContainer: {
    inspect: jest.Mock;
    logs: jest.Mock;
    exec: jest.Mock;
    stop: jest.Mock;
    remove: jest.Mock;
    stats: jest.Mock;
    update: jest.Mock;
    restart: jest.Mock;
    start: jest.Mock;
    getArchive: jest.Mock;
    putArchive: jest.Mock;
    modem: {
      demuxStream: jest.Mock;
    };
  };
  mockExec: {
    start: jest.Mock;
    inspect: jest.Mock;
  };
  mockStream: NodeJS.ReadWriteStream;
  mockNetwork: {
    inspect: jest.Mock;
    connect: jest.Mock;
    disconnect: jest.Mock;
    remove: jest.Mock;
    id: string;
  };
  mockImage: {
    inspect: jest.Mock;
  };
  mockVolume: { remove: jest.Mock };
}

/** One container, image, network and volume for every id. Each test decides what they answer. */
export function createDockerDoubles(): DockerDoubles {
  // Create mock stream
  const mockStream: DockerDoubles['mockStream'] = {
    write: jest.fn(),
    end: jest.fn(),
    on: jest.fn((event: string, callback: () => void) => {
      // Simulate stream end after a short delay for testing
      if (event === 'end') {
        setTimeout(() => callback(), 10);
      }

      return mockStream;
    }),
    once: jest.fn(),
    removeListener: jest.fn(),
    removeAllListeners: jest.fn(),
    setMaxListeners: jest.fn(),
    getMaxListeners: jest.fn(),
    listeners: jest.fn(),
    rawListeners: jest.fn(),
    emit: jest.fn(),
    listenerCount: jest.fn(),
    prependListener: jest.fn(),
    prependOnceListener: jest.fn(),
    eventNames: jest.fn(),
    pipe: jest.fn(),
    unpipe: jest.fn(),
    pause: jest.fn(),
    resume: jest.fn(),
    isPaused: jest.fn(),
    unshift: jest.fn(),
    read: jest.fn(),
    setEncoding: jest.fn(),
    destroy: jest.fn(),
    [Symbol.asyncIterator]: jest.fn(),
  } as never;
  // Create mock exec
  const mockExec: DockerDoubles['mockExec'] = {
    start: jest.fn().mockResolvedValue(mockStream),
    inspect: jest.fn().mockResolvedValue({ ExitCode: 0 }),
  };
  // Create mock container
  const mockContainer: DockerDoubles['mockContainer'] = {
    inspect: jest.fn(),
    logs: jest.fn(),
    exec: jest.fn().mockResolvedValue(mockExec),
    stop: jest.fn(),
    remove: jest.fn(),
    stats: jest.fn(),
    update: jest.fn().mockResolvedValue(undefined),
    restart: jest.fn().mockResolvedValue(undefined),
    start: jest.fn().mockResolvedValue(undefined),
    getArchive: jest.fn().mockRejectedValue({ statusCode: 404 }),
    putArchive: jest.fn().mockResolvedValue(undefined),
    modem: {
      demuxStream: jest.fn(),
    },
  };
  const mockVolume: DockerDoubles['mockVolume'] = { remove: jest.fn().mockResolvedValue(undefined) };
  // Create mock network
  const mockNetwork: DockerDoubles['mockNetwork'] = {
    inspect: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
    remove: jest.fn(),
    id: 'test-network-id',
  };
  const mockImage: DockerDoubles['mockImage'] = {
    inspect: jest.fn().mockResolvedValue({ Id: 'image-id' }),
  };
  // Create mock Docker instance
  const mockDocker: DockerDoubles['mockDocker'] = {
    getContainer: jest.fn().mockReturnValue(mockContainer),
    getImage: jest.fn().mockReturnValue(mockImage),
    getNetwork: jest.fn().mockReturnValue(mockNetwork),
    createNetwork: jest.fn().mockResolvedValue(mockNetwork),
    pull: jest.fn().mockResolvedValue(undefined),
  } as never;

  return { mockStream, mockExec, mockContainer, mockVolume, mockNetwork, mockImage, mockDocker };
}
