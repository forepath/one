import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Simulator } from './lib/simulator.mjs';

/** Starts a simulation. With a certificate it runs in a container, under the names of the other systems. */
export async function simulate(simulation, env = process.env) {
  const simulator = new Simulator(simulation);
  const folder = env.E2E_SIMULATOR_CERTIFICATE;
  const port = await simulator.listen({
    port: Number(env.E2E_SIMULATOR_PORT ?? 0),
    ...(folder
      ? {
          host: '0.0.0.0',
          tls: {
            key: readFileSync(join(folder, 'key.pem')),
            cert: readFileSync(join(folder, 'cert.pem')),
          },
        }
      : {}),
  });

  console.log(`Simulator listens on ${port}`);
  process.once('SIGTERM', () => simulator.stop());

  return simulator;
}
