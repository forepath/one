import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';

import { ContainerDraftsFacade } from '../../state/container-drafts/container-drafts.facade';
import { RESOURCES } from '../../testing/container-manager.testing';
import { SERVICE_SWARM, swarmDetail } from '../../testing/container-swarms.testing';
import { configureTab, notify, POINTS, swarms } from '../../testing/container-tab.testing';

import { ContainerManagerTabComponent } from './container-manager-tab.component';

jest.mock('ng-apexcharts', () => jest.requireActual('../../testing/apexcharts.testing'));

describe('ContainerManagerTabComponent', () => {
  function setup(state: Record<string, unknown> = {}, draft = false, overview: object = SERVICE_SWARM) {
    const { call, set } = configureTab(state);

    swarms.ofService.mockReturnValue(of(overview));

    if (draft) {
      TestBed.inject(ContainerDraftsFacade).offerProject({
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        name: 'blog',
        composeYaml: 'services: {}',
        env: 'A=secret',
        origin: 'application-store:ghost@1.0.0',
        notes: ['Add a DNS record.'],
      });
    }

    const fixture = TestBed.createComponent(ContainerManagerTabComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.detectChanges();

    const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const button = (id: string) => {
      const element = byId(id);

      return element instanceof HTMLButtonElement ? element : (element?.querySelector('button') ?? null);
    };
    const show = async () => {
      fixture.detectChanges();
      // Never stable: the swarm is looked up again and again.
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };

    return {
      fixture,
      byId,
      button,
      show,
      call,
      set: async (key: string, value: unknown) => {
        set(key, value);
        await show();
      },
      click: async (id: string) => {
        button(id)?.click();
        await show();
      },
      /** Opens a dialog's checkbox or field by its id. */
      check: async (id: string) => {
        document.querySelector<HTMLInputElement>(`#${id}`)?.click();
        await show();
      },
      text: () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '',
    };
  }

  describe('resource list', () => {
    it('shows every kind with its rows, and the details once something is selected', async () => {
      const { byId, text, set, call } = setup();

      expect(call('enter')).toHaveBeenCalledWith('sub-1', 'item-1', false);
      expect(byId('container-manager-panels')).toBeNull();

      for (const type of ['compose', 'container', 'image', 'volume', 'network']) {
        expect(byId(`container-manager-group-${type}`)).not.toBeNull();
      }

      expect(text()).toContain('12.3%');
      byId('container-manager-row-volume')?.click();
      expect(call('select')).toHaveBeenCalledWith({ type: 'volume', id: 'shop_data' });
      await set('selected$', { type: 'volume', id: 'shop_data' });
      expect(byId('container-manager-volume')).not.toBeNull();
      await set('selected$', { type: 'volume', id: 'gone' });
      expect(byId('container-manager-panels')).toBeNull();
    });

    it('searches all kinds and hides the swarm meanwhile', async () => {
      const { byId, fixture, show, text } = setup();
      const search = fixture.nativeElement.querySelector('input') as HTMLInputElement;

      expect(byId('container-manager-row-swarm')).not.toBeNull();
      search.value = 'shop_data';
      search.dispatchEvent(new Event('input'));
      await show();
      expect(byId('container-manager-row-swarm')).toBeNull();
      expect(byId('container-manager-group-volume')).not.toBeNull();
      expect(byId('container-manager-group-container')).toBeNull();
      search.value = 'nothing like it';
      search.dispatchEvent(new Event('input'));
      await show();
      expect(text()).toContain('No resources match the search.');
    });

    it('offers to install Docker, and waits for it', async () => {
      const { byId, button, click, call, set, text } = setup({
        resources$: null,
        dockerMissing$: { installing: false },
      });

      expect(byId('container-manager-no-docker')?.textContent).toContain('Docker is not installed on this host.');
      await click('container-manager-install-docker');
      expect(call('installDocker')).toHaveBeenCalled();
      await set('dockerMissing$', { installing: true });
      expect(button('container-manager-install-docker')?.disabled).toBe(true);
      expect(text()).toContain('Installing Docker.');
    });

    it('says when there is nothing, when it loads and when it failed', async () => {
      const empty = { ...RESOURCES, composeProjects: [], containers: [], images: [], volumes: [], networks: [] };
      const { byId, set, text } = setup({ resources$: empty, error$: 'Server does not answer' });

      expect(byId('container-manager-no-resources')).not.toBeNull();
      expect(text()).toContain('Server does not answer');
      await set('loadingResources$', true);
      await set('resources$', null);
      expect(byId('container-manager-no-resources')).toBeNull();
      expect(byId('container-manager-group-container')).toBeNull();
    });

    it('loads again on demand, the swarm included, and the swarm every 15 seconds', async () => {
      jest.useFakeTimers();

      const { fixture, button, call } = setup();

      expect(swarms.ofService).toHaveBeenCalledTimes(1);
      button('container-manager-refresh')?.click();
      expect(call('reload')).toHaveBeenCalledTimes(1);
      expect(swarms.ofService).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(15_000);
      expect(swarms.ofService).toHaveBeenCalledTimes(3);
      expect(swarms.ofService).toHaveBeenLastCalledWith('sub-1', 'item-1', false);
      fixture.componentRef.setInput('itemId', 'item-2');
      fixture.detectChanges();
      expect(call('enter')).toHaveBeenLastCalledWith('sub-1', 'item-2', false);
      expect(swarms.ofService).toHaveBeenCalledTimes(4);
      fixture.destroy();
      expect(call('clear')).toHaveBeenCalled();
      jest.advanceTimersByTime(60_000);
      expect(swarms.ofService).toHaveBeenCalledTimes(4);
      jest.useRealTimers();
    });

    it('opens the swarm of the server, which closes the selection and the editor', async () => {
      const swarm = swarmDetail();
      const overview = { ...SERVICE_SWARM, swarm, node: swarm.nodes[0] };
      const { byId, call, show, set } = setup({}, false, overview);

      byId('container-manager-row-swarm')?.click();
      await show();
      expect(call('closeComposeEditor')).toHaveBeenCalled();
      expect(call('select')).toHaveBeenCalledWith(null);
      expect(byId('container-manager-swarm')).not.toBeNull();
      byId('container-manager-row-volume')?.click();
      await set('selected$', { type: 'volume', id: 'shop_data' });
      expect(byId('container-manager-swarm')).toBeNull();
    });
  });

  describe('container', () => {
    const select = (id: string, state = {}) => setup({ selected$: { type: 'container', id }, ...state });

    it('shows facts, usage with limits and what it uses', async () => {
      const { byId, text, show, fixture, call } = select('ctr-1', { selectedContainerId$: 'ctr-1' });

      await show();
      expect(byId('container-manager-container')?.textContent).toContain('healthy');
      expect(byId('container-manager-container')?.textContent).toContain('(web)');
      expect(text()).toContain('12.3% (limit 1.5)');
      expect(text()).toContain('(limit 1.0 GB)');
      expect(text()).toContain('7 (no limit)');

      const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a')];

      links.find((link) => link.textContent === 'nginx')?.click();
      expect(call('select')).toHaveBeenLastCalledWith({ type: 'image', id: 'sha256:img' });
      links.find((link) => link.textContent === 'shop')?.click();
      expect(call('select')).toHaveBeenLastCalledWith({ type: 'compose', id: 'shop' });
    });

    it('starts at once, and asks before it stops or restarts', async () => {
      const stopped = select('ctr-2');

      await stopped.show();
      expect(stopped.button('container-manager-stop')).toBeNull();
      await stopped.click('container-manager-start');
      expect(stopped.call('runContainerAction')).toHaveBeenCalledWith('ctr-2', 'start');
      TestBed.resetTestingModule();

      const { click, call } = select('ctr-1');

      await click('container-manager-stop');
      expect(call('runContainerAction')).not.toHaveBeenCalled();

      const confirm = () =>
        [...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((entry) =>
          ['Stop', 'Restart'].includes(entry.textContent?.trim() ?? ''),
        );

      confirm()?.click();
      expect(call('runContainerAction')).toHaveBeenCalledWith('ctr-1', 'stop');
      await click('container-manager-restart');
      confirm()?.click();
      expect(call('runContainerAction')).toHaveBeenLastCalledWith('ctr-1', 'restart');
    });

    it('locks containers of a swarm and of other add-ons, and everything while an action runs', async () => {
      for (const [id, title] of [
        ['ctr-3', 'belongs to a swarm'],
        ['ctr-4', 'Managed by Applications'],
      ]) {
        const { button, show } = select(id);

        await show();

        for (const action of ['stop', 'restart', 'limits']) {
          expect(button(`container-manager-${action}`)?.disabled).toBe(true);
          expect(button(`container-manager-${action}`)?.title).toContain(title);
        }

        TestBed.resetTestingModule();
      }

      const { button, show } = select('ctr-1', { pendingAction$: 'container:ctr-1' });

      await show();
      expect(button('container-manager-stop')?.disabled).toBe(true);
    });

    it('draws the history and changes its range', async () => {
      const { set, text, byId, call } = select('ctr-1', { loadingStatsHistory$: true });

      await set('loadingLogs$', true);
      expect(text()).toContain('Loading resource history...');
      expect(text()).toContain('Loading logs...');
      await set('loadingStatsHistory$', false);
      expect(text()).toContain('No resource history yet.');
      await set('statsHistoryPoints$', POINTS);
      expect(text()).toContain('CPU %: 2 of 100');
      expect(text()).toContain('Memory: 2 of 4096');

      byId('metric-range-24h')?.querySelector('button')?.click();
      expect(call('setStatsHistoryRange')).toHaveBeenCalledWith('24h', false);
    });

    it('shows the logs and stays at their end until somebody scrolls up', async () => {
      const { set, fixture, text, show } = select('ctr-1', { selectedContainerId$: 'ctr-1' });

      await show();
      expect(text()).toContain('No log output yet.');
      await set('logLines$', ['2026-12-14T12:00:00Z ERROR broken', 'GET /']);
      await set('logsTruncated$', true);
      await set('logsCollectedAt$', '2026-12-14T12:00:00.000Z');

      const logs = (fixture.nativeElement as HTMLElement).querySelector('pre[role="log"]') as HTMLElement;

      expect(logs.textContent).toContain('ERROR broken');
      expect(text()).toContain('older lines were truncated');
      Object.defineProperty(logs, 'scrollHeight', { value: 500, configurable: true });
      Object.defineProperty(logs, 'clientHeight', { value: 100, configurable: true });
      await set('logLines$', ['one']);
      expect(logs.scrollTop).toBe(500);
      logs.scrollTop = 10;
      logs.dispatchEvent(new Event('scroll'));
      await set('logLines$', ['one', 'two']);
      expect(logs.scrollTop).toBe(10);
      logs.scrollTop = 390;
      logs.dispatchEvent(new Event('scroll'));
      await set('logLines$', ['one', 'two', 'three']);
      expect(logs.scrollTop).toBe(500);
    });

    it('copies the name and shows it for two seconds', async () => {
      const writeText = jest.fn(async () => undefined);

      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

      const { click, byId, show } = select('ctr-1');

      await click('container-manager-copy');
      await show();
      expect(writeText).toHaveBeenCalledWith('shop-web-1');
      expect(byId('container-manager-copy')?.querySelector('.bi-check2')).not.toBeNull();
      expect(notify.success).not.toHaveBeenCalled();
    });

    it('opens the limits: of the project for its containers, of the container itself otherwise', async () => {
      const { click } = select('ctr-2');

      await click('container-manager-limits');
      expect(document.body.textContent).toContain('single');
    });
  });

  describe('image, volume and network', () => {
    it.each([
      ['image', 'sha256:img'],
      ['image', `sha256:${'b'.repeat(64)}`],
      ['volume', 'shop_data'],
      ['volume', 'busy'],
      ['network', 'net-1'],
      ['network', 'net-2'],
      ['network', 'net-3'],
    ])('shows %s %s', async (type, id) => {
      const { byId, show } = setup({ selected$: { type, id } });

      await show();
      expect(byId(`container-manager-${type}`)).not.toBeNull();
    });

    it('removes after a question, unless it is used or owned', async () => {
      const { click, call, set, button, byId } = setup({ selected$: { type: 'volume', id: 'shop_data' } });

      await click('container-manager-remove');
      expect(document.body.textContent).toContain('Remove the volume shop_data?');
      [...document.querySelectorAll<HTMLButtonElement>('.modal button')]
        .find(({ textContent }) => textContent?.trim() === 'Remove')
        ?.click();
      expect(call('removeResource')).toHaveBeenCalledWith('volume', 'shop_data');
      await set('selected$', { type: 'volume', id: 'busy' });
      expect(button('container-manager-remove')?.disabled).toBe(true);
      expect(button('container-manager-remove')?.title).toContain('Managed by Applications');
      await set('selected$', { type: 'image', id: 'sha256:img' });
      expect(button('container-manager-remove')?.title).toContain('In use by containers');
      await set('selected$', { type: 'network', id: 'net-2' });
      expect(byId('container-manager-remove')).toBeNull();
    });
  });

  describe('compose projects', () => {
    it.each(['shop', 'split', 'owned', 'left'])('shows %s', async (id) => {
      const { button, show } = setup({ selected$: { type: 'compose', id } });

      await show();
      expect(button('container-manager-compose-edit')?.disabled).toBe(id !== 'shop');
      expect(button('container-manager-compose-limits')?.disabled).toBe(id !== 'shop');
      expect(button('container-manager-compose-redeploy')?.disabled).toBe(id === 'owned' || id === 'left');
      expect(button('container-manager-compose-remove')?.disabled).toBe(id === 'owned');
    });

    it('creates one', async () => {
      const { click, call, set, button, byId, show } = setup();

      await click('container-manager-new-compose');
      expect(call('openComposeEditor')).toHaveBeenCalledWith(null);
      await set('composeEditor$', { name: null, loading: false, files: null });
      expect(button('container-manager-compose-save')?.disabled).toBe(true);

      const name = document.querySelector<HTMLInputElement>('#cmComposeName') as HTMLInputElement;
      const yaml = byId('container-manager-compose-yaml')?.querySelector('textarea') as HTMLTextAreaElement;

      expect(yaml.value).toContain('image: nginx:alpine');
      name.value = 'Not valid';
      name.dispatchEvent(new Event('input'));
      await show();
      expect(button('container-manager-compose-save')?.disabled).toBe(true);
      name.value = ' blog ';
      name.dispatchEvent(new Event('input'));
      yaml.value = 'services: {}';
      yaml.dispatchEvent(new Event('input'));
      await show();
      await click('container-manager-compose-save');
      expect(call('saveCompose')).toHaveBeenCalledWith('blog', true, {
        composeYaml: 'services: {}',
        env: '',
        pull: true,
        renewVolumes: false,
      });
    });

    it('edits the files, with the values of the .env hidden at first', async () => {
      const { click, call, set, byId, check, text } = setup({ selected$: { type: 'compose', id: 'shop' } });

      await click('container-manager-compose-edit');
      expect(call('openComposeEditor')).toHaveBeenCalledWith('shop');
      await set('composeEditor$', { name: 'shop', loading: true, files: null });
      expect(text()).toContain('Loading compose files...');
      await set('composeEditor$', {
        name: 'shop',
        loading: false,
        files: { name: 'shop', composeYaml: 'services: { a: {} }', env: 'A=secret', configFiles: ['/srv/c.yaml'] },
      });
      expect(text()).toContain('/srv/c.yaml');
      expect(text()).not.toContain('secret');
      await click('container-manager-compose-env-reveal');
      expect(byId('container-manager-compose-env')?.querySelector('textarea')?.value).toBe('A=secret');
      await check('cmComposeRenew');
      await click('container-manager-compose-save');
      expect(call('saveCompose')).toHaveBeenCalledWith('shop', false, {
        composeYaml: 'services: { a: {} }',
        env: 'A=secret',
        pull: false,
        renewVolumes: true,
      });
    });

    it('opens the editor with the files another add-on prepared, once', async () => {
      const { call, set, click, text } = setup({}, true);

      expect(call('openComposeEditor')).toHaveBeenCalledWith(null);
      await set('composeEditor$', { name: null, loading: false, files: null });
      expect(text()).toContain('Prefilled from the template ghost 1.0.0');
      expect(text()).toContain('Add a DNS record.');
      await click('container-manager-compose-save');
      expect(call('saveCompose')).toHaveBeenCalledWith('blog', true, {
        composeYaml: 'services: {}',
        env: 'A=secret',
        pull: true,
        renewVolumes: false,
        origin: 'application-store:ghost@1.0.0',
      });
      expect(TestBed.inject(ContainerDraftsFacade).takeProject('sub-1', 'item-1')).toBeNull();
    });

    it('shows errors above the open editor, and as a notice otherwise', async () => {
      const { set, byId, call } = setup();

      await set('actionError$', 'Port is taken');
      expect(notify.error).toHaveBeenCalledTimes(1);
      expect(call('clearActionError')).toHaveBeenCalledTimes(1);
      await set('actionError$', null);
      await set('composeEditor$', { name: null, loading: false, files: null });
      await set('actionError$', 'Port is taken');
      expect(notify.error).toHaveBeenCalledTimes(1);
      expect(byId('container-manager-action-error')?.textContent).toContain('Port is taken');
      byId('container-manager-action-error')?.querySelector('button')?.click();
      expect(call('clearActionError')).toHaveBeenCalledTimes(2);
    });

    it('closes the editor', async () => {
      const { set, call, fixture } = setup();

      await set('composeEditor$', { name: null, loading: false, files: null });
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
        .find(({ textContent }) => textContent?.trim() === 'Cancel')
        ?.click();
      expect(call('closeComposeEditor')).toHaveBeenCalled();
    });

    it('deploys again with options that start unset every time', async () => {
      const { click, check, call } = setup({ selected$: { type: 'compose', id: 'shop' } });

      await click('container-manager-compose-redeploy');
      await check('cmRedeployPull');
      await click('container-manager-redeploy-submit');
      expect(call('redeployCompose')).toHaveBeenLastCalledWith('shop', { pull: true, renewVolumes: false });
      await click('container-manager-compose-redeploy');
      await click('container-manager-redeploy-submit');
      expect(call('redeployCompose')).toHaveBeenLastCalledWith('shop', { pull: false, renewVolumes: false });
    });

    it('removes one, and tells about what an add-on left behind', async () => {
      const { click, check, call, set, byId } = setup({ selected$: { type: 'compose', id: 'shop' } });

      await click('container-manager-compose-remove');
      expect(byId('container-manager-remove-compose-left-over')).toBeNull();
      await check('cmRemoveVolumes');
      await click('container-manager-remove-compose-submit');
      expect(call('removeCompose')).toHaveBeenCalledWith('shop', true);
      await set('selected$', { type: 'compose', id: 'left' });
      await click('container-manager-compose-remove');
      expect(byId('container-manager-remove-compose-left-over')).not.toBeNull();
      await click('container-manager-remove-compose-submit');
      expect(call('removeCompose')).toHaveBeenLastCalledWith('left', false);
    });
  });

  it('opens and closes the list on small screens', async () => {
    const { fixture, show } = setup({ selected$: { type: 'volume', id: 'shop_data' } });
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector('[aria-controls="containerManagerSidebar"]') as HTMLElement;

    (toggle.querySelector('button') ?? toggle).click();
    await show();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const backdrop = el.querySelector<HTMLButtonElement>('button[aria-label="Close resources panel"]');

    expect(backdrop).not.toBeNull();
    backdrop?.click();
    await show();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.debugElement.query(By.css('button[aria-label="Close resources panel"]'))).toBeNull();
  });
});
