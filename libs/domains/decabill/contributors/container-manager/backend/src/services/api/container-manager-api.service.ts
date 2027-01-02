import type { ContainerManagerApi } from '@decabill/container-manager-api';
import { Injectable } from '@nestjs/common';

import { ContainerHostsApiService } from './container-hosts-api.service';
import { ContainerProjectsApiService } from './container-projects-api.service';
import { ContainerSwarmsApiService } from './container-swarms-api.service';

/** What other add-ons use of Containers. */
@Injectable()
export class ContainerManagerApiService implements ContainerManagerApi {
  constructor(
    readonly hosts: ContainerHostsApiService,
    readonly projects: ContainerProjectsApiService,
    readonly swarms: ContainerSwarmsApiService,
  ) {}
}
