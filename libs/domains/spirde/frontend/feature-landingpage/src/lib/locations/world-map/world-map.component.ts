import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID } from '@angular/core';

import { cityLabel } from '../city-label';
import { arcPath, connectPoints, dotOffset, landPath, mapSites, type MapProvider } from '../datacenter-map';
import { WORLD_MAP } from '../world-map.data';

/** Section of the map; the height follows from the width. */
export interface MapView {
  x: number;
  y: number;
  width: number;
}

export const WORLD_VIEW: MapView = { x: 0, y: 0, width: WORLD_MAP.width };

/** Dotted world map with the locations of the given providers and the links Interconnect can set up between them. */
@Component({
  selector: 'framework-spirde-world-map',
  standalone: true,
  imports: [],
  templateUrl: './world-map.component.html',
  styleUrl: './world-map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeWorldMapComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly providers = input.required<readonly MapProvider[]>();
  readonly view = input<MapView>(WORLD_VIEW);

  protected readonly land = landPath();
  protected readonly landDot = WORLD_MAP.step * 0.5;

  protected readonly viewBox = computed(() => {
    const { x, y, width } = this.view();

    return `${x} ${y} ${width} ${(width * WORLD_MAP.height) / WORLD_MAP.width}`;
  });
  /** Size of dots and lines relative to the world view: they grow slower than the map when it is zoomed. */
  protected readonly scale = computed(() => Math.sqrt(this.view().width / WORLD_MAP.width));

  private readonly sites = computed(() => mapSites(this.providers()));
  protected readonly links = computed(() => {
    const sites = this.sites();

    return connectPoints(sites).map(([from, to]) => arcPath(sites[from], sites[to]));
  });
  protected readonly dots = computed(() =>
    this.sites().flatMap((site) =>
      site.providers.map((provider, index) => {
        const offset = dotOffset(index, site.providers.length, 3.4 * this.scale());

        return {
          key: `${site.city.name}-${provider.id}`,
          x: site.x + offset.x,
          y: site.y + offset.y,
          color: provider.color,
          label: `${provider.name}: ${cityLabel(site.city, this.locale)}`,
        };
      }),
    ),
  );
}
