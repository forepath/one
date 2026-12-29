import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  LOCALE_ID,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';

import { cityName, countryName } from './city-label';
import { countSites, MAP_PROVIDERS, mapSites, WORLD_AREAS, worldAreaOf, type WorldArea } from './datacenter-map';
import { SpirdeWorldMapComponent, type MapView, WORLD_VIEW } from './world-map/world-map.component';

interface NamedMapView extends MapView {
  id: string;
  label: string;
}

@Component({
  selector: 'framework-spirde-locations',
  standalone: true,
  imports: [
    FpcButtonComponent,
    NgTemplateOutlet,
    RouterModule,
    SpirdeCtaComponent,
    SpirdeFeatureGridComponent,
    SpirdePageHeroComponent,
    SpirdeWorldMapComponent,
  ],
  templateUrl: './locations.component.html',
  styleUrl: './locations.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeLocationsComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly providers = MAP_PROVIDERS;
  readonly views: readonly NamedMapView[] = [
    { id: 'world', label: $localize`:@@featureSpirde-locations-view-world:World`, ...WORLD_VIEW },
    { id: 'europe', label: $localize`:@@featureSpirde-locations-view-europe:Europe`, x: 440, y: 20, width: 200 },
    {
      id: 'america',
      label: $localize`:@@featureSpirde-locations-view-america:North America`,
      x: 125,
      y: 60,
      width: 220,
    },
    { id: 'asia', label: $localize`:@@featureSpirde-locations-view-asia:Asia-Pacific`, x: 620, y: 90, width: 360 },
  ];

  readonly view = signal(this.views[0]);
  readonly providerId = signal<string | null>(null);

  readonly selectedProviders = computed(() =>
    this.providers.filter((provider) => !this.providerId() || provider.id === this.providerId()),
  );
  private readonly sites = computed(() => mapSites(this.selectedProviders()));
  private readonly areaLabels: Record<WorldArea, string> = {
    europe: $localize`:@@featureSpirde-locations-view-europe:Europe`,
    'north-america': $localize`:@@featureSpirde-locations-view-america:North America`,
    'asia-pacific': $localize`:@@featureSpirde-locations-view-asia:Asia-Pacific`,
    'middle-east-africa': $localize`:@@featureSpirde-locations-area-mea:Middle East and Africa`,
    'south-america': $localize`:@@featureSpirde-locations-area-south-america:South America`,
  };
  /** The same data as text: one row per world area, every city once with its providers. */
  readonly directory = computed(() => {
    const sites = this.sites()
      .map(({ city, providers }) => ({
        name: cityName(city, this.locale),
        country: countryName(city.country, this.locale),
        area: worldAreaOf(city.country),
        providers,
        providerNames: providers.map(({ name }) => name).join(', '),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, this.locale));

    return WORLD_AREAS.map((area) => ({
      area,
      label: this.areaLabels[area],
      sites: sites.filter((site) => site.area === area),
    })).filter(({ sites: found }) => found.length);
  });
  readonly summary = this.countSummary();

  readonly technology: readonly SpirdeFeature[] = [
    {
      icon: 'lock',
      title: $localize`:@@featureSpirde-locations-tech-interconnect:Network interconnect`,
      text: $localize`:@@featureSpirde-locations-tech-interconnect-text:Servers talk to each other directly through encrypted tunnels. Hub and spoke is possible too.`,
    },
    {
      icon: 'signpost-2',
      title: $localize`:@@featureSpirde-locations-tech-routing:Real routing`,
      text: $localize`:@@featureSpirde-locations-tech-routing-text:Static routes or dynamic routing with OSPF, BGP and BFD, for networks that need to heal themselves.`,
    },
    {
      icon: 'building',
      title: $localize`:@@featureSpirde-locations-tech-office:Office and laptops`,
      text: $localize`:@@featureSpirde-locations-tech-office-text:Add routers and devices outside the cloud, so internal services never have to be public.`,
    },
    {
      icon: 'box-seam',
      title: $localize`:@@featureSpirde-locations-tech-open:Open technology`,
      text: $localize`:@@featureSpirde-locations-tech-open-text:Linux, Docker, Traefik and ClamAV. Nothing on your server is a proprietary black box.`,
    },
  ];

  constructor() {
    const linkedProvider = inject(ActivatedRoute).snapshot.queryParamMap.get('provider');

    // `?provider=` of a link. Only after the first render: the prerendered page always shows every provider.
    afterNextRender(() => {
      if (this.providers.some(({ id }) => id === linkedProvider)) {
        this.providerId.set(linkedProvider);
      }
    });
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-locations-meta-title:Multi-cloud network and data center locations`,
      description: $localize`:@@featureSpirde-locations-meta-description:Managed servers with seven cloud providers around the world, connected through encrypted private networks. See every location on the map.`,
      keywords: $localize`:@@featureSpirde-locations-meta-keywords:data center locations, multi cloud, encrypted private network, managed server Germany`,
    });
  }

  private countSummary(): string {
    const { cities, countries } = countSites(this.providers);

    return $localize`:@@featureSpirde-locations-counts:${this.providers.length}:PROVIDERS: providers, ${cities}:CITIES: cities, ${countries}:COUNTRIES: countries`;
  }
}
