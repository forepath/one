import { createHash } from 'crypto';
import { PassThrough, Readable } from 'stream';

type Labels = Record<string, string>;

export interface FakeAnswer {
  contains: string;
  output?: string;
  error?: string;
  exitCode?: number;
}

/** What a fake container answers. Everything else is the same for all. */
export interface FakeContainer {
  inspect?: Record<string, unknown>;
  missing?: boolean;
  /** Errors by method, thrown once per entry. */
  errors?: Record<string, { statusCode?: number; message: string }[]>;
  archive?: Buffer;
  logs?: string;
  /** Output and exit code by a part of the command. */
  answers?: FakeAnswer[];
}

export interface FakeHost {
  containers?: Record<string, FakeContainer>;
  /** Answer of containers that were created during the test. */
  created?: FakeContainer;
  images?: Record<string, { labels?: Labels; env?: string[] } | null>;
  networks?: Record<string, Record<string, unknown> | null>;
  listed?: Record<string, unknown>[];
  info?: Record<string, unknown>;
}

const readable = (value: unknown): unknown => {
  if (Buffer.isBuffer(value)) {
    return `Buffer(${value.length}) ${createHash('sha256').update(value).digest('hex')}`;
  }

  if (Array.isArray(value)) return value.map(readable);

  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, readable(entry)]));
  }

  return typeof value === 'function' ? 'function' : value;
};

/** What was asked for, what came back and what was logged, by the name of the case. */
export type RecordedCalls = Record<string, { calls: string[]; answer: unknown; logs: string[] }>;

/** One line per call, in the order of the calls. `undefined` stays visible, because it is part of what is sent. */
const describeCall = (name: string, args: unknown[]): string =>
  `${name}(${args
    .map((arg) => JSON.stringify(readable(arg), (_key, value) => (value === undefined ? '<undefined>' : value), 1))
    .join(', ')})`.replace(/\n */g, '');
const frame = (stream: 1 | 2, text: string): Buffer => {
  const head = Buffer.alloc(8);

  head[0] = stream;
  head.writeUInt32BE(Buffer.byteLength(text), 4);

  return Buffer.concat([head, Buffer.from(text)]);
};

/** A container runtime in memory that writes down every call it receives, with all arguments. */
export function createDockerRecorder(host: FakeHost): { docker: unknown; calls: string[] } {
  const calls: string[] = [];
  let created = 0;
  const record = (name: string, args: unknown[]): void => void calls.push(describeCall(name, args));
  const container = (id: string, fake: FakeContainer = {}): Record<string, unknown> => {
    const fail = (method: string): void => {
      const error = fake.errors?.[method]?.shift();

      if (error) throw Object.assign(new Error(error.message), { statusCode: error.statusCode });
    };
    const answer =
      (method: string, result: (...args: unknown[]) => unknown) =>
      async (...args: unknown[]): Promise<unknown> => {
        record(`container[${id}].${method}`, args);

        if (fake.missing) throw Object.assign(new Error('no such container'), { statusCode: 404 });

        fail(method);

        return result(...args);
      };

    return {
      id,
      inspect: answer('inspect', () => ({
        Id: id,
        Name: `/${id}`,
        State: { Running: true, StartedAt: '2026-01-02T03:04:05Z' },
        Config: { Image: 'worker:1', Env: ['A=1'], Labels: {} },
        HostConfig: {},
        NetworkSettings: { Networks: {} },
        Mounts: [],
        ...fake.inspect,
      })),
      start: answer('start', () => undefined),
      stop: answer('stop', () => undefined),
      restart: answer('restart', () => undefined),
      remove: answer('remove', () => undefined),
      rename: answer('rename', () => undefined),
      wait: answer('wait', () => ({ StatusCode: 0 })),
      putArchive: answer('putArchive', () => undefined),
      getArchive: answer('getArchive', () => {
        if (!fake.archive) throw Object.assign(new Error('no such file'), { statusCode: 404 });

        return Readable.from([fake.archive]);
      }),
      logs: answer('logs', (options) =>
        (options as { follow?: boolean }).follow
          ? Readable.from([Buffer.from('live\n')])
          : Buffer.from(fake.logs ?? ''),
      ),
      stats: (options: unknown, callback: (error: unknown, stats: unknown) => void) => {
        record(`container[${id}].stats`, [options]);
        callback(null, { cpu_stats: {} });
      },
      modem: {
        demuxStream: (source: NodeJS.ReadableStream, out: PassThrough, err: PassThrough) => {
          source.on('data', (chunk: Buffer) => (chunk[0] === 2 ? err : out).write(chunk.subarray(8)));
          source.on('end', () => {
            out.end();
            err.end();
          });
        },
      },
      exec: answer('exec', (options) => {
        const { Cmd, Tty } = options as { Cmd: string[]; Tty?: boolean };
        const reply: Partial<FakeAnswer> = fake.answers?.find(({ contains }) => Cmd.join(' ').includes(contains)) ?? {};

        return {
          start: async (startOptions: unknown) => {
            record(`exec.start`, [startOptions]);

            const stream = new PassThrough();
            const written: string[] = [];
            const out = reply.output ?? '';
            const chunks = Tty ? [Buffer.from(out)] : [frame(1, out), ...(reply.error ? [frame(2, reply.error)] : [])];
            const write = stream.write.bind(stream);
            const end = stream.end.bind(stream);
            const source = Object.assign(stream, {
              write: (text: string) => {
                written.push(text);

                return true;
              },
              end: () => {
                record('exec.stdin', [written]);

                return stream;
              },
            });

            setImmediate(() => {
              for (const chunk of chunks) write(chunk);

              end();
            });

            return source;
          },
          inspect: async () => ({ Running: false, ExitCode: reply.exitCode ?? 0 }),
        };
      }),
    };
  };
  const known = new Map<string, Record<string, unknown>>();
  const find = (id: string): Record<string, unknown> => {
    if (!known.has(id)) known.set(id, container(id, host.containers?.[id] ?? { missing: true }));

    return known.get(id) as Record<string, unknown>;
  };
  const network = (name: string): Record<string, unknown> => ({
    id: `id-of-${name}`,
    inspect: async () => {
      record(`network[${name}].inspect`, []);

      const found = host.networks?.[name];

      if (!found) throw Object.assign(new Error('no such network'), { statusCode: 404 });

      return found;
    },
    connect: async (...args: unknown[]) => record(`network[${name}].connect`, args),
    disconnect: async (...args: unknown[]) => record(`network[${name}].disconnect`, args),
    remove: async (...args: unknown[]) => record(`network[${name}].remove`, args),
  });
  const pulled = new Set<string>();
  const docker = {
    getContainer: (id: string) => find(id),
    getImage: (name: string) => ({
      inspect: async () => {
        record(`image[${name}].inspect`, []);

        const image = host.images && name in host.images ? host.images[name] : {};

        if (!image && !pulled.has(name)) throw Object.assign(new Error('no such image'), { statusCode: 404 });

        return { Id: `sha256:${name}`, Config: { Labels: image?.labels ?? {}, Env: image?.env ?? [] } };
      },
    }),
    getNetwork: network,
    getVolume: (name: string) => ({
      remove: async (...args: unknown[]) => record(`volume[${name}].remove`, args),
    }),
    createContainer: async (options: Record<string, unknown>) => {
      const id = `created-${++created}`;

      record('createContainer', [options]);
      // The runtime and the labels of the request are what Docker reports afterwards
      known.set(
        id,
        container(id, {
          ...host.created,
          inspect: {
            Config: { Image: options['Image'], Env: [], Labels: options['Labels'] ?? {} },
            HostConfig: { Runtime: 'runc', ...(options['HostConfig'] as object) },
            ...host.created?.inspect,
          },
        }),
      );

      return known.get(id);
    },
    createVolume: async (options: unknown) => record('createVolume', [options]),
    createNetwork: async (options: { Name: string }) => {
      record('createNetwork', [options]);

      return network(options.Name);
    },
    listContainers: async (options: unknown) => {
      record('listContainers', [options]);

      return host.listed ?? [];
    },
    listVolumes: async (options: unknown) => {
      record('listVolumes', [options]);

      return { Volumes: [{ Name: 'left-over' }] };
    },
    info: async () => {
      record('info', []);

      return host.info ?? {};
    },
    pull: (name: string, callback: (error: unknown, stream: unknown) => void) => {
      record('pull', [name]);
      pulled.add(name);
      callback(null, Readable.from([]));
    },
    modem: { followProgress: (_stream: unknown, done: () => void) => done() },
  };

  return { docker, calls };
}
