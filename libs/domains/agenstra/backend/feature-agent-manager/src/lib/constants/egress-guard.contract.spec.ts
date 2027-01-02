import { readFileSync } from 'fs';
import { join } from 'path';

import { EGRESS_GUARD_EXPLICIT_PROXY_PORT } from './egress-guard.constants';

const DOCKERFILE = join(
  __dirname,
  '../../../../../../../../apps/agenstra/backend-agent-manager/Dockerfile.worker-microvm',
);

describe('image of virtual machines behind an egress guard', () => {
  it("relays the egress guard's explicit proxy port from the guest loopback", () => {
    expect(readFileSync(DOCKERFILE, 'utf8')).toContain(
      `ENV AGENSTRA_MICROVM_LOOPBACK_PORTS=${EGRESS_GUARD_EXPLICIT_PROXY_PORT}`,
    );
  });
});
