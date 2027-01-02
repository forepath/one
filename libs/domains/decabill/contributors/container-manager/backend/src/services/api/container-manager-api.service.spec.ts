import { ContainerManagerApiService } from './container-manager-api.service';

describe('ContainerManagerApiService', () => {
  it('offers servers, projects and swarms', () => {
    const [hosts, projects, swarms] = [{}, {}, {}] as never[];
    const api = new ContainerManagerApiService(hosts as never, projects as never, swarms as never);

    expect([api.hosts, api.projects, api.swarms]).toEqual([hosts, projects, swarms]);
  });
});
