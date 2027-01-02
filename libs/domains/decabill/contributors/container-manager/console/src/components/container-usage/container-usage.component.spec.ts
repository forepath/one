import { WORLD } from '../../testing/container-tab.testing';
import { render } from '../../testing/swarm-views.testing';

import { ContainerUsageComponent } from './container-usage.component';

describe('ContainerUsageComponent', () => {
  it('writes limits next to the usage', () => {
    const text = render(ContainerUsageComponent, { container: WORLD.containers[0] }).el.textContent?.replace(
      /\s+/g,
      ' ',
    );

    expect(text).toContain('12.3% (limit 1.5)');
    expect(text).toContain('(512.0 MB / 1.0 GB ) (limit 1.0 GB)');
    expect(text).toContain('7 (no limit)');
  });

  it('is empty without measurements', () => {
    expect(render(ContainerUsageComponent, { container: WORLD.containers[1] }).el.textContent?.trim()).toBe('');
  });
});
