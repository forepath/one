import { configureTab, POINTS } from '../../testing/container-tab.testing';
import { render } from '../../testing/swarm-views.testing';

import { ContainerMonitoringComponent } from './container-monitoring.component';

jest.mock('ng-apexcharts', () => jest.requireActual('../../testing/apexcharts.testing'));

describe('ContainerMonitoringComponent', () => {
  it('draws the processor, and the memory when it is known', () => {
    const { set } = configureTab({ statsHistoryPoints$: POINTS }, true);
    const { el, fixture } = render(ContainerMonitoringComponent);
    const charts = () => [...el.querySelectorAll('.chart')].map(({ textContent }) => textContent);

    expect(charts()).toEqual(['CPU %: 2 of 100', 'Memory: 2 of 4096']);
    set(
      'statsHistoryPoints$',
      POINTS.map((point) => ({ ...point, memoryUsageBytes: null, memoryLimitBytes: null })),
    );
    fixture.detectChanges();
    expect(charts()).toEqual(['CPU %: 2 of 100']);
  });

  it('waits for the history, and says when there is none', () => {
    const { set } = configureTab({ loadingStatsHistory$: true }, true);
    const { el, fixture } = render(ContainerMonitoringComponent);

    expect(el.textContent).toContain('Loading resource history...');
    set('loadingStatsHistory$', false);
    fixture.detectChanges();
    expect(el.textContent).toContain('No resource history yet.');
  });
});
