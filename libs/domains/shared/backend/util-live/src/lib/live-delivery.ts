import type { RegisteredLiveArea } from './live-registry.service';
import { LIVE_MAX_ENTRIES_PER_AREA } from './live.constants';
import type { LiveBusMessage, LiveNotice, LiveViewer, LiveWatch } from './live.types';

export interface LiveWatcher {
  readonly viewer: LiveViewer;
  readonly watches: readonly LiveWatch[];
  /** Areas that the viewer may read completely. Everybody else only learns about their own entries. */
  readonly readsAll: ReadonlySet<string>;
}

type Changes = Extract<LiveBusMessage, { kind: 'changes' }>['changes'];

function isWatched({ area, id }: LiveNotice, watches: readonly LiveWatch[]): boolean {
  return watches.some((watch) => watch.area === area && (!watch.id || !id || watch.id === id));
}

/** A change of many entries becomes one notice for the area, so that the console reloads once. */
function shorten(notices: readonly LiveNotice[]): LiveNotice[] {
  const byArea = new Map<string, LiveNotice[]>();

  for (const notice of notices) byArea.set(notice.area, [...(byArea.get(notice.area) ?? []), notice]);

  return [...byArea].flatMap(([area, ofArea]) =>
    ofArea.length > LIVE_MAX_ENTRIES_PER_AREA ? [{ area, action: 'updated' as const }] : ofArea,
  );
}

/** Asks the read rules once per message, no matter how many people are connected. */
async function findReaders(
  changes: Changes,
  find: (area: string) => RegisteredLiveArea | undefined,
): Promise<Map<string, ReadonlySet<string>>> {
  const readers = new Map<string, ReadonlySet<string>>();
  const areas = new Set(changes.map(({ area }) => area));

  for (const area of areas) {
    const ofArea = changes.filter((change) => change.area === area && change.id);
    const unknown = ofArea.flatMap(({ id, userIds }) => (id && !userIds ? [id] : []));
    const found = unknown.length > 0 ? await find(area)?.access.readersOf(unknown) : undefined;

    for (const { id, userIds } of ofArea) readers.set(`${area}:${id}`, new Set(userIds ?? found?.get(id ?? '') ?? []));
  }

  return readers;
}

/** Decides who learns about which change. Whoever may not read an entry does not learn that it exists. */
export async function deliver<T extends LiveWatcher>(
  changes: Changes,
  watchers: readonly T[],
  find: (area: string) => RegisteredLiveArea | undefined,
): Promise<Map<T, LiveNotice[]>> {
  const interested = watchers
    .map((watcher) => ({ watcher, watched: changes.filter((change) => isWatched(change, watcher.watches)) }))
    .filter(({ watched }) => watched.length > 0);
  const limited = new Set(
    interested.flatMap(({ watcher, watched }) => watched.filter(({ area }) => !watcher.readsAll.has(area))),
  );
  const readers = await findReaders([...limited], find);
  const result = new Map<T, LiveNotice[]>();

  for (const { watcher, watched } of interested) {
    const allowed = watched.filter(
      ({ area, id }) => watcher.readsAll.has(area) || readers.get(`${area}:${id}`)?.has(watcher.viewer.userId),
    );

    if (allowed.length > 0) {
      result.set(watcher, shorten(allowed.map(({ area, id, action }) => ({ area, ...(id ? { id } : {}), action }))));
    }
  }

  return result;
}
