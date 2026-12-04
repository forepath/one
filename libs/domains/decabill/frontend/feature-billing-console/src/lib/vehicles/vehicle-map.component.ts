import { isPlatformBrowser } from '@angular/common';
import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  type OnDestroy,
  PLATFORM_ID,
  booleanAttribute,
  effect,
  inject,
  SecurityContext,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { AdminVehiclesService } from '@forepath/decabill/frontend/data-access-billing-console';
import type * as Leaflet from 'leaflet';
import { firstValueFrom } from 'rxjs';

import {
  type VehicleMapMarker,
  type VehicleMapMarkerKind,
  type VehicleMapPoint,
  vehicleMapConfig$,
} from './vehicle-geo';

type LeafletModule = typeof Leaflet;

/** Marker colours (SVG attributes: plain colours, CSS variables are not resolved there). */
const MARKER_COLORS: Record<VehicleMapMarkerKind, string> = {
  start: '#198754',
  end: '#dc3545',
  waypoint: '#0d6efd',
  fuel: '#fd7e14',
  accident: '#dc3545',
  pick: '#6f42c1',
  point: '#0d6efd',
};
const ROUTE_COLOR = '#0d6efd';
/** Centre of Germany / Central Europe when there is nothing to show. */
const DEFAULT_CENTER: [number, number] = [51.16, 10.45];
const DEFAULT_ZOOM = 5;

/**
 * Fleet map (Leaflet, tiles from the backend's map configuration): markers, a recorded GPS track (solid) or the
 * planned route start, waypoints, destination (dashed straight lines), and an optional pick mode that reports the
 * clicked position. Created in the browser only (SSR never loads Leaflet); markers are circle markers (no image
 * icons). Fits the view to the shown content.
 */
@Component({
  selector: 'framework-vehicle-map',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block' },
  template: `
    <div
      #mapHost
      class="vehicle-map rounded border"
      [class.vehicle-map--pick]="pick()"
      [style.height]="height()"
      role="region"
      [attr.aria-label]="ariaLabel()"
      data-testid="vehicle-map"
    ></div>
    @if (pick()) {
      <p class="small text-body-secondary mt-1 mb-0" i18n="@@featureVehiclesMap-pickHint">
        Click on the map to set the position.
      </p>
    }
  `,
  styles: [
    `
      .vehicle-map {
        width: 100%;
        min-height: 10rem;
        background: var(--bs-tertiary-bg);
        z-index: 0;
      }

      .vehicle-map--pick {
        cursor: crosshair;
      }
    `,
  ],
})
export class VehicleMapComponent implements AfterViewInit, OnDestroy {
  readonly markers = input<readonly VehicleMapMarker[]>([]);
  /** Recorded GPS track (solid line); wins over `route`. */
  readonly track = input<readonly VehicleMapPoint[]>([]);
  /** Planned route without a track (dashed straight lines). */
  readonly route = input<readonly VehicleMapPoint[]>([]);
  readonly pick = input(false, { transform: booleanAttribute });
  readonly height = input('18rem');
  readonly ariaLabel = input($localize`:@@featureVehiclesMap-aria:Map`);
  /** Clicked position in pick mode. */
  readonly picked = output<VehicleMapPoint>();

  private readonly platformId = inject(PLATFORM_ID);
  private readonly zone = inject(NgZone);
  private readonly service = inject(AdminVehiclesService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly mapHost = viewChild<ElementRef<HTMLElement>>('mapHost');

  private leaflet: LeafletModule | null = null;
  private map: Leaflet.Map | null = null;
  private overlays: Leaflet.LayerGroup | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;
  private readonly ready = signal(false);

  constructor() {
    effect(() => {
      const markers = this.markers();
      const track = this.track();
      const route = this.route();

      if (this.ready()) this.render(markers, track, route);
    });
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    void this.init();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.map?.remove();
    this.map = null;
  }

  private async init(): Promise<void> {
    const [module, config] = await Promise.all([import('leaflet'), firstValueFrom(vehicleMapConfig$(this.service))]);
    const L = ((module as unknown as { default?: LeafletModule }).default ?? module) as LeafletModule;
    const host = this.mapHost()?.nativeElement;

    if (this.destroyed || !host) return;

    this.leaflet = L;
    this.zone.runOutsideAngular(() => {
      const map = L.map(host, { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, scrollWheelZoom: true });

      L.tileLayer(config.tileUrl, {
        // Leaflet renders the attribution as HTML (links): Angular's sanitizer keeps links, drops scripts / handlers.
        attribution: this.sanitizer.sanitize(SecurityContext.HTML, config.attribution ?? '') ?? '',
        maxZoom: config.maxZoom || 19,
        // The console sends no referrer; tile servers (OSM tile usage policy) require one.
        referrerPolicy: 'strict-origin-when-cross-origin',
      } as Leaflet.TileLayerOptions).addTo(map);
      this.overlays = L.layerGroup().addTo(map);
      map.on('click', (event: Leaflet.LeafletMouseEvent) => {
        if (!this.pick()) return;

        const lat = Math.round(event.latlng.lat * 1e6) / 1e6;
        const lon = Math.round(L.Util.wrapNum(event.latlng.lng, [-180, 180], true) * 1e6) / 1e6;

        this.zone.run(() => this.picked.emit({ lat, lon }));
      });
      this.map = map;

      // Maps in dialogs / tabs start hidden or mid-animation: re-measure whenever the box changes.
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => map.invalidateSize());
        this.resizeObserver.observe(host);
      }
    });
    this.ready.set(true);
  }

  private render(
    markers: readonly VehicleMapMarker[],
    track: readonly VehicleMapPoint[],
    route: readonly VehicleMapPoint[],
  ): void {
    const L = this.leaflet;
    const map = this.map;
    const overlays = this.overlays;

    if (!L || !map || !overlays) return;

    this.zone.runOutsideAngular(() => {
      overlays.clearLayers();

      const bounds: Leaflet.LatLngExpression[] = [];
      const line = track.length > 1 ? track : route;

      if (line.length > 1) {
        const latLngs = line.map((p) => [p.lat, p.lon] as [number, number]);

        L.polyline(latLngs, {
          color: ROUTE_COLOR,
          weight: 4,
          opacity: 0.8,
          dashArray: track.length > 1 ? undefined : '8 8',
        }).addTo(overlays);
        bounds.push(...latLngs);
      }

      for (const marker of markers) {
        const kind = marker.kind ?? 'point';
        const color = MARKER_COLORS[kind] ?? MARKER_COLORS.point;
        const circle = L.circleMarker([marker.lat, marker.lon], {
          radius: kind === 'waypoint' ? 6 : 8,
          color: '#ffffff',
          weight: 2,
          fillColor: color,
          fillOpacity: 1,
        }).addTo(overlays);

        // Labels are user data (addresses): Leaflet renders string content as HTML, so pass a text node.
        if (marker.label) circle.bindTooltip(markerLabelElement(marker.label));

        bounds.push([marker.lat, marker.lon]);
      }

      if (bounds.length === 1) {
        map.setView(bounds[0], Math.min(15, map.getMaxZoom() || 15));
      } else if (bounds.length > 1) {
        map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 16 });
      }
    });
  }
}

/** A tooltip element showing `label` as plain text (never parsed as HTML). */
export function markerLabelElement(label: string): HTMLElement {
  const element = document.createElement('span');

  element.textContent = label;

  return element;
}
