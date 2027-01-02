const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Keeps the tools away from live systems. Another address has to be named exactly in `E2E_ALLOW_HOST`, by a person who
 * wants that.
 */
export function assertAllowed(address, env = process.env) {
  const { hostname, host } = new URL(address);

  if (!LOCAL.has(hostname) && env.E2E_ALLOW_HOST !== host) {
    throw new Error(
      `${host} is not a local address. To allow it, set E2E_ALLOW_HOST=${host}`,
    );
  }

  return address;
}
