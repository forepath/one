/** Postgres computes it, so that the clocks of the servers do not matter. */
export const leaseEnd = (seconds: number) => () => `now() + make_interval(secs => ${Math.ceil(seconds)})`;
