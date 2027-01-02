import { VOLUME_ID_PATTERN } from '../../constants/swarm-volume-scripts.constants';
import type {
  SwarmFoundData,
  SwarmImageFacts,
  SwarmVolumeContainer,
  SwarmVolumeInspection,
  SwarmVolumeRestore,
  SwarmVolumeStatus,
} from '../../types/swarm-volumes.types';
import { swarmSections } from '../swarms/swarm-sections.utils';

function parseRestore(at?: string, backupAt?: string): SwarmVolumeRestore | null {
  const time = (value?: string): number | null => {
    const seconds = Number(value);

    // Years 2001 to 2286: anything else is not a time.
    return Number.isSafeInteger(seconds) && seconds >= 1e9 && seconds < 1e10 ? seconds : null;
  };
  const restored = time(at);

  return restored === null ? null : { at: restored, backupAt: time(backupAt) };
}

/** Null: the program does not run on the server (or is an older one). */
export function parseVolumeStatus(raw: string): Map<string, SwarmVolumeStatus> | null {
  const sections = swarmSections(raw);

  if (sections['guard']?.trim() !== 'ok' || sections['volumes'] === undefined) return null;

  return new Map(
    sections['volumes'].split('\n').flatMap((line): Array<[string, SwarmVolumeStatus]> => {
      const [id = '', state = '', count, used, held, at, backupAt] = line.trim().split(/\s+/);

      return VOLUME_ID_PATTERN.test(id)
        ? [
            [
              id,
              {
                state,
                count: Number(count) || 0,
                used: used === 'used',
                held: held === 'held',
                restored: parseRestore(at, backupAt),
              },
            ],
          ]
        : [];
    }),
  );
}

export function parseVolumeInspection(raw: string): SwarmVolumeInspection | null {
  const match = /^(filled|empty|none) (\d+) (\d+)(?: (\d+))?(?: (\d+))?\s*$/m.exec(raw);

  return match
    ? {
        data: match[1] as SwarmVolumeInspection['data'],
        count: Number(match[2]),
        users: Number(match[3]),
        restored: parseRestore(match[4], match[5]),
      }
    : null;
}

export function parseVolumeContainers(raw: string): SwarmVolumeContainer[] {
  return raw.split('\n').flatMap((line) => {
    const [volumeId = '', serviceId = '', name = ''] = line.trim().split(' ');

    return VOLUME_ID_PATTERN.test(volumeId)
      ? [{ volumeId, serviceId: serviceId === '-' ? '' : serviceId, name: name.replace(/^\//, '') }]
      : [];
  });
}

export function parseFoundData(raw: string): SwarmFoundData[] {
  return raw.split('\n').flatMap((line) => {
    const match = /^(\d+) (path|(?:docker|folder):[a-zA-Z0-9_.-]+) (\d+) (\d+)$/.exec(line.trim());

    return match
      ? [{ index: Number(match[1]), source: match[2] as string, bytes: Number(match[3]), users: Number(match[4]) }]
      : [];
  });
}

/** Facts by image; images that could not be read are missing. */
export function parseImageFacts(raw: string, images: readonly string[]): Map<string, SwarmImageFacts> {
  const facts = new Map<string, SwarmImageFacts>();

  for (const line of raw.split('\n')) {
    const match = /^(\d+) (-|sha256:[0-9a-f]{64}) (\{.*\})$/.exec(line.trim());
    const image = match ? images[Number(match[1])] : undefined;

    if (!match || !image) continue;

    try {
      const { Volumes: volumes } = JSON.parse(match[3] as string) as { Volumes?: Record<string, unknown> | null };

      facts.set(image, {
        image: match[2] === '-' || image.includes('@') ? image : `${image}@${match[2]}`,
        volumes: Object.keys(volumes ?? {}),
      });
    } catch {
      // Not read: the caller refuses the image.
    }
  }

  return facts;
}
