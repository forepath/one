import { createHash, randomUUID } from 'node:crypto';

import type {
  ContainerProjectOwner,
  OwnedStackInfo,
  OwnedStackInput,
  SwarmInfo,
  SwarmServiceRuntime,
} from '@decabill/container-manager-api';
import { parseYamlDocument } from '@forepath/decabill/shared/util-app-store';
import { NotFoundException } from '@nestjs/common';

interface FakeStack extends OwnedStackInfo {
  name: string;
  owner: string;
  composeYaml: string;
  env: string;
}

export function servicesOf(composeYaml: string): Record<string, { image: string }> {
  return (
    (parseYamlDocument(composeYaml, 'compose.yaml', 1 << 20) as { services?: Record<string, { image: string }> })
      .services ?? {}
  );
}

/** What the store asks the Containers add-on for, without Docker. */
export class FakeSwarms {
  infos = new Map<string, SwarmInfo>();

  stacks = new Map<string, FakeStack>();

  /** Stacks stay on their way while it is set. */
  hold = false;

  /** Every deploy ends like this. */
  next: Partial<Pick<FakeStack, 'state' | 'error' | 'openVolumes' | 'uncheckedServers'>> = {};

  /** Images whose containers never get ready. */
  broken: string[] = [];

  /** Images whose containers end with an error soon after every start. */
  exiting: string[] = [];

  /** Applications or services that do not run, for example because their server is off. */
  down: string[] = [];

  answers = true;

  /** Containers get new ids with every look. */
  crashing = false;

  questions: Array<{ key: string; question: object | null }> = [];

  volumes: string[] = [];

  deleted: string[] = [];

  deleteError: Error | null = null;

  commands: string[] = [];

  commandCode = 0;

  restarted = 0;

  removals = 0;

  /** Networks that exist, and those something else still uses. */
  networks = new Set<string>();

  busyNetworks = new Set<string>();

  private looks = 0;

  /** What Docker says about the server with the containers; null: it answers. */
  away: 'down' | 'unknown' | null = null;

  async getSwarm(swarmId: string, actor: { userId?: string; asAdmin?: boolean }): Promise<SwarmInfo> {
    const info = this.infos.get(swarmId);

    if (!info || (!actor.asAdmin && info.userId !== actor.userId)) throw new NotFoundException('Swarm not found');

    return info;
  }

  async listByUser(userId: string): Promise<SwarmInfo[]> {
    return [...this.infos.values()].filter((info) => info.userId === userId);
  }

  async listByIds(ids: readonly string[]): Promise<SwarmInfo[]> {
    return [...this.infos.values()].filter(({ id }) => ids.includes(id));
  }

  async previewOwned(
    _swarm: string,
    _owner: ContainerProjectOwner,
    input: OwnedStackInput,
  ): Promise<{ key: string; question: object | null }[]> {
    const answered = new Set((input.volumes ?? []).map(({ key }) => key));

    return this.questions.map(({ key, question }) => ({ key, question: answered.has(key) ? null : question }));
  }

  hashFiles(composeYaml: string, env: string | null | undefined): string {
    return createHash('sha256')
      .update(JSON.stringify([composeYaml, env ?? '']))
      .digest('hex');
  }

  async deployOwned(swarmId: string, owner: ContainerProjectOwner, input: OwnedStackInput): Promise<OwnedStackInfo> {
    const stack: FakeStack = {
      id: this.stacks.get(owner.ref)?.id ?? randomUUID(),
      state: this.hold ? 'pending' : 'deployed',
      error: null,
      openVolumes: 0,
      uncheckedServers: [],
      ...this.next,
      revision: (this.stacks.get(owner.ref)?.revision ?? 0) + 1,
      name: input.name,
      owner: owner.ref,
      composeYaml: input.composeYaml,
      env: input.env ?? '',
      contentHash: this.hashFiles(input.composeYaml, input.env),
    };

    for (const [network] of input.composeYaml.matchAll(/decabill-swarm-web-[0-9a-f]{32}/g)) this.networks.add(network);

    if (!this.infos.get(swarmId)?.started) stack.state = 'pending';

    this.stacks.set(owner.ref, stack);

    return { ...stack };
  }

  async restartOwned(): Promise<void> {
    this.restarted += 1;
  }

  async listOwnedVolumes(): Promise<string[]> {
    return this.stacks.size > 0 ? [...this.volumes] : [];
  }

  async removeOwned(_swarm: string, owner: ContainerProjectOwner): Promise<void> {
    this.removals += 1;

    if (!this.hold) this.stacks.delete(owner.ref);
  }

  async removeNetwork(_swarm: string, network: string): Promise<boolean> {
    if (
      this.busyNetworks.has(network) ||
      [...this.stacks.values()].some((s) => s.state !== 'failed' && s.composeYaml.includes(network))
    ) {
      return false;
    }

    this.networks.delete(network);

    return true;
  }

  async findOwnedStack(_swarm: string, owner: ContainerProjectOwner): Promise<OwnedStackInfo | null> {
    const stack = this.stacks.get(owner.ref);

    return stack ? { ...stack } : null;
  }

  async listOwnedStacks(): Promise<Map<string, OwnedStackInfo>> {
    return new Map(this.stacks);
  }

  async deleteReleasedVolume(_swarm: string, id: string): Promise<void> {
    if (this.deleteError) throw this.deleteError;

    this.deleted.push(id);
  }

  async findRuntime(): Promise<Map<string, SwarmServiceRuntime[]> | null> {
    if (!this.answers) return null;

    this.looks += 1;

    return new Map(
      [...this.stacks.values()].map((stack) => [
        stack.name,
        Object.entries(servicesOf(stack.composeYaml)).map(([service, { image }]) => {
          const exits = this.exiting.includes(image);
          const up = !exits && !this.broken.includes(image) && !this.down.includes(stack.name);

          return {
            service,
            running: up && !this.away ? 1 : 0,
            lost: { down: 0, unknown: 0, ...(up && this.away ? { [this.away]: 1 } : {}) },
            wanted: 1,
            completed: null,
            updating: false,
            tasks: up ? [`${stack.revision}-${service}${this.crashing ? `-${this.looks}` : ''}`] : [],
            error: up ? null : 'task: non-zero exit (1)',
            failures: exits ? [`${stack.revision}-${service}-${this.looks}`] : [],
            unsteady: false,
          };
        }),
      ]),
    );
  }

  async execInService(
    _swarm: string,
    stack: string,
    service: string,
    command: readonly string[],
  ): Promise<{ code: number; stdout: string; stderr: string }> {
    this.commands.push(`${stack}_${service}: ${command.join(' ')}`);

    return { code: this.commandCode, stdout: '', stderr: this.commandCode ? 'broken' : '' };
  }
}
