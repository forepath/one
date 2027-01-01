import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';

const MB = 1024 * 1024;

/** `MemAvailable` of `/proc/meminfo`. */
export function parseMeminfo(text) {
  const match = /^MemAvailable:\s+(\d+) kB/m.exec(text);

  return match ? Math.floor(Number(match[1]) / 1024) : undefined;
}

/** Free, inactive, speculative and purgeable pages of `vm_stat` on macOS. */
export function parseVmStat(text) {
  const pageSize = Number(/page size of (\d+) bytes/.exec(text)?.[1]);
  const pages = [
    ...text.matchAll(
      /^Pages (?:free|inactive|speculative|purgeable):\s+(\d+)/gm,
    ),
  ].map(([, count]) => Number(count));

  return pageSize
    ? Math.floor((pages.reduce((sum, count) => sum + count, 0) * pageSize) / MB)
    : undefined;
}

/** Memory left below the limit of the container. File cache counts as free, because the kernel gives it back. */
export function parseCgroup(max, current, stat) {
  const limit = Number(max.trim());

  if (!Number.isFinite(limit)) {
    return undefined;
  }

  const cache = Number(/^inactive_file (\d+)/m.exec(stat)?.[1] ?? 0);

  return Math.floor((limit - Number(current) + cache) / MB);
}

function attempt(read) {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** Memory in MB that new programs can use: of the computer, or of the container if that is less. */
export function availableMemoryMb() {
  const computer =
    (process.platform === 'linux' &&
      attempt(() => parseMeminfo(readFileSync('/proc/meminfo', 'utf8')))) ||
    (process.platform === 'darwin' &&
      attempt(() =>
        parseVmStat(execFileSync('vm_stat', { encoding: 'utf8' })),
      )) ||
    Math.floor(os.freemem() / MB);
  const container = attempt(() =>
    parseCgroup(
      ...['max', 'current', 'stat'].map((name) =>
        readFileSync(`/sys/fs/cgroup/memory.${name}`, 'utf8'),
      ),
    ),
  );

  return container === undefined ? computer : Math.min(computer, container);
}
