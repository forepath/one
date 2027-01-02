/// <reference types="jest" />
import { ContainerComposeProjectsRepository } from '../repositories/container-compose-projects.repository';
import { ContainerAccessService } from '../services/hosts/container-access.service';
import { ContainerHostService } from '../services/hosts/container-host.service';
import { ContainerOwnersService } from '../services/hosts/container-owners.service';
import { ContainerComposeFilesService } from '../services/projects/container-compose-files.service';
import { ContainerOwnedProjectsService } from '../services/projects/container-owned-projects.service';
import { ContainerProjectHostService } from '../services/projects/container-project-host.service';
import { ContainerProjectsService } from '../services/projects/container-projects.service';

import { InlineComposeFilesService } from './compose-files.testing';
import { createServices } from './create-services.testing';

/** The services for compose projects over a server and a table that are not real. */
export class ProjectServices {
  private readonly target = { item: { id: 'item-1' }, ownerUserId: 'user-1', host: '203.0.113.5', privateKey: 'KEY' };
  readonly ssh = { exec: jest.fn() };
  readonly access = { resolveHostTarget: jest.fn(), recordAction: jest.fn() };
  readonly composeProjects = {
    findByItemAndName: jest.fn(),
    upsert: jest.fn(),
    claim: jest.fn(),
    markDeployed: jest.fn(),
    delete: jest.fn(),
    listOwnedByItem: jest.fn(),
    deleteOwned: jest.fn(),
  };
  readonly state = {
    /** What the containers of the project say about their owner. */
    owners: '/\n',
    /** References that add-ons still know. */
    known: new Set(['inst-1', 'inst-2']),
  };
  private readonly host = {
    runOnHost: async (_item: unknown, command: string, _timeoutMs?: number, _waitMs?: number, input?: string) =>
      command.endsWith('sort -u')
        ? { code: 0, stdout: this.state.owners, stderr: '' }
        : await this.ssh.exec(
            this.target.host,
            22,
            'root',
            this.target.privateKey,
            command,
            input !== undefined ? { input } : {},
          ),
  };
  private readonly owners = {
    areLeftOver: async (_item: string, _name: string, refs: Array<{ ref: string }>) =>
      refs.length > 0 && !refs.some(({ ref }) => this.state.known.has(ref)),
    ownerOf: (module: string) => ({
      module,
      label: module === 'application-store' ? 'Application Store' : module,
    }),
  };
  private readonly get = createServices([
    [ContainerAccessService, this.access],
    [ContainerHostService, this.host],
    [ContainerOwnersService, this.owners],
    [ContainerComposeProjectsRepository, this.composeProjects],
    [ContainerComposeFilesService, new InlineComposeFilesService()],
  ]);
  readonly projects = this.get(ContainerProjectsService);
  readonly ownedProjects = this.get(ContainerOwnedProjectsService);
  readonly projectHost = this.get(ContainerProjectHostService);

  readonly reset = (): void => {
    for (const mock of [this.ssh.exec, ...Object.values(this.access), ...Object.values(this.composeProjects)])
      mock.mockReset();

    this.state.owners = '/\n';
    this.access.resolveHostTarget.mockResolvedValue(this.target);
    this.composeProjects.findByItemAndName.mockResolvedValue(null);
    this.composeProjects.claim.mockResolvedValue(true);
    this.composeProjects.listOwnedByItem.mockResolvedValue([]);
  };
}

export function createProjectServices(): ProjectServices {
  return new ProjectServices();
}
