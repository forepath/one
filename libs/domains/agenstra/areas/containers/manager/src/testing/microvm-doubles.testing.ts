import { Readable } from 'stream';

export const MICROVM_LABELS = {
  'io.agenstra.microvm.protocol': '1',
  'io.agenstra.environment-mount': '1',
};

type Doubles<Names extends string> = Record<Names, jest.Mock>;

export type ContainerDouble = { id: string } & Doubles<
  | 'inspect'
  | 'exec'
  | 'start'
  | 'stop'
  | 'remove'
  | 'wait'
  | 'restart'
  | 'rename'
  | 'putArchive'
  | 'getArchive'
  | 'logs'
>;

/** A dockerode exec double whose stream emits `output` and whose inspect reports `exitCode`. */
export function execDouble(output = '', exitCode = 0): Doubles<'start' | 'inspect'> {
  return {
    start: jest.fn().mockImplementation(async () => Readable.from(output ? [Buffer.from(output)] : [])),
    inspect: jest.fn().mockResolvedValue({ Running: false, ExitCode: exitCode }),
  };
}

export function containerDouble(id: string, labels: Record<string, string> = {}): ContainerDouble {
  return {
    id,
    inspect: jest.fn().mockResolvedValue({
      Id: id,
      Name: `/${id}`,
      State: { Running: true },
      Config: { Image: 'image', Env: [], Labels: labels },
      HostConfig: { Runtime: 'runc' },
      NetworkSettings: { Networks: {} },
      Mounts: [],
    }),
    exec: jest.fn().mockImplementation(async () => execDouble()),
    start: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined),
    remove: jest.fn().mockResolvedValue(undefined),
    wait: jest.fn().mockResolvedValue({ StatusCode: 0 }),
    restart: jest.fn().mockResolvedValue(undefined),
    rename: jest.fn().mockResolvedValue(undefined),
    putArchive: jest.fn().mockResolvedValue(undefined),
    getArchive: jest.fn().mockRejectedValue({ statusCode: 404 }),
    logs: jest.fn().mockResolvedValue(Buffer.from('agenstra-probe-stdout\nagenstra-probe-stderr\n')),
  };
}

export interface MicrovmDoubles {
  docker: Record<string, jest.Mock>;
  containers: Map<string, ContainerDouble>;
  /** Labels of every image. A test can replace them. */
  image: { labels: Record<string, string> };
}

/** A host whose images and new containers are virtual machines. Containers it does not know are normal ones. */
export function createMicrovmDoubles(): MicrovmDoubles {
  const containers: MicrovmDoubles['containers'] = new Map();
  const image = { labels: MICROVM_LABELS as Record<string, string> };
  const docker: MicrovmDoubles['docker'] = {
    getContainer: jest.fn((id: string) => {
      if (!containers.has(id)) {
        containers.set(id, containerDouble(id));
      }

      return containers.get(id);
    }),
    getImage: jest.fn(() => ({
      inspect: jest.fn().mockResolvedValue({ Id: 'sha256:img', Config: { Labels: image.labels } }),
    })),
    createVolume: jest.fn().mockResolvedValue({}),
    getVolume: jest.fn(() => ({ remove: jest.fn().mockResolvedValue(undefined) })),
    createContainer: jest.fn(async (options: { name?: string; Labels?: Record<string, string> }) => {
      const id = options.name ?? `created-${containers.size}`;
      const container = containerDouble(id, image.labels);

      containers.set(id, container);

      return container;
    }),
  };

  return { docker, containers, image };
}
