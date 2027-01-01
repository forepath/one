/** Memory one job of each kind usually takes, and what has to be free before it may start, in MB. */
export const KINDS = {
  small: { usesMb: 1500, needsMb: 4000 },
  heavy: { usesMb: 5000, needsMb: 6000 },
};
/** A job is stopped below this, before the computer runs out of memory. */
export const DANGER_MB = 1500;
/** A heavy job that waits this long lets no further small job pass. */
const PATIENCE_MS = 5 * 60_000;
const SIZES = [
  { memoryMb: 32_000, cores: 16, small: 3, smallNextToHeavy: 3 },
  { memoryMb: 16_000, cores: 8, small: 2, smallNextToHeavy: 2 },
  { memoryMb: 8_000, cores: 4, small: 1, smallNextToHeavy: 1 },
  { memoryMb: 0, cores: 0, small: 1, smallNextToHeavy: 0 },
];

/** How many jobs this computer carries: the smaller result of memory and cores counts. */
export function placesFor({ memoryMb, cores }) {
  return (
    SIZES.find((size) => memoryMb >= size.memoryMb && cores >= size.cores) ??
    SIZES.at(-1)
  );
}

/**
 * Why a job has to wait, or `undefined` if it may start.
 *
 * @param job the waiting job
 * @param jobs all jobs of this computer, running and waiting
 * @param machine available memory now and number of cores
 */
export function reasonToWait(job, jobs, machine, now = Date.now()) {
  const others = jobs.filter(({ id }) => id !== job.id);
  const running = others.filter(({ state }) => state === 'running');
  const before = (other) =>
    other.created < job.created ||
    (other.created === job.created && other.id < job.id);
  const ahead = others.filter(
    (other) => other.state === 'waiting' && before(other),
  );
  const count = (kind) => running.filter((other) => other.kind === kind).length;
  // What the running jobs use comes back, so it counts as memory of this computer.
  const memoryMb =
    machine.availableMb +
    running.reduce((sum, { kind }) => sum + KINDS[kind].usesMb, 0);
  const places = placesFor({ memoryMb, cores: machine.cores });

  if (job.kind === 'heavy') {
    if (count('heavy') > 0) return 'another heavy job is running';
    if (places.smallNextToHeavy < count('small'))
      return 'a small job has to end first';
  } else {
    if (count('small') >= places.small)
      return `${count('small')} small job(s) running, which is the limit here`;
    if (count('heavy') > 0 && count('small') >= places.smallNextToHeavy)
      return 'a heavy job is running';
    if (
      ahead.some(
        (other) => other.kind === 'heavy' && now - other.created > PATIENCE_MS,
      )
    )
      return 'a heavy job has been waiting for a long time and goes first';
  }

  if (ahead.some(({ kind }) => kind === job.kind))
    return `an earlier ${job.kind} job goes first`;

  const needed = KINDS[job.kind].needsMb;

  return machine.availableMb < needed
    ? `only ${machine.availableMb} MB of memory are free, ${needed} MB are needed`
    : undefined;
}
