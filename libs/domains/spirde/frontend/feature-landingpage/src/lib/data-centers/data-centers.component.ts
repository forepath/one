import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdeBuildingIllustrationComponent } from '../illustrations/building-illustration/building-illustration.component';
import { MAP_PROVIDERS } from '../locations/datacenter-map';
import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';

import { PROVIDER_EVIDENCE } from './provider-evidence';

/** What data centers are checked for, and where each provider publishes its proof. */
@Component({
  selector: 'framework-spirde-data-centers',
  standalone: true,
  imports: [
    FpcButtonComponent,
    RouterModule,
    SpirdeBuildingIllustrationComponent,
    SpirdeCtaComponent,
    SpirdeFeatureGridComponent,
    SpirdePageHeroComponent,
  ],
  templateUrl: './data-centers.component.html',
  styleUrl: './data-centers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeDataCentersComponent {
  readonly providers = MAP_PROVIDERS.map((provider) => ({ ...provider, ...PROVIDER_EVIDENCE[provider.id] }));

  /** What ISO/IEC 27001 (Annex A, physical controls) looks at in the building, with a photo each. */
  readonly checks = [
    {
      photo: 'access',
      title: $localize`:@@featureSpirde-dc-check-access:Who gets in`,
      text: $localize`:@@featureSpirde-dc-check-access-text:Secured areas, controlled entry and monitoring. Racks stay locked, and only people with a reason get to them.`,
    },
    {
      photo: 'cooling',
      title: $localize`:@@featureSpirde-dc-check-supply:Power and cooling`,
      text: $localize`:@@featureSpirde-dc-check-supply-text:Servers have to be protected against failures of their supply. Here, cold air comes through the floor between the closed racks.`,
    },
    {
      photo: 'cabling',
      title: $localize`:@@featureSpirde-dc-check-hardware:Cables and hardware`,
      text: $localize`:@@featureSpirde-dc-check-hardware-text:Protected cabling, regular maintenance and storage media that are wiped or destroyed before they leave the house.`,
    },
  ];

  readonly standards: readonly SpirdeFeature[] = [
    {
      icon: 'shield-check',
      title: 'ISO/IEC 27001',
      text: $localize`:@@featureSpirde-dc-std-27001:The international standard for managing information security. An accredited body issues the certificate and checks it again every year.`,
    },
    {
      icon: 'clipboard-check',
      title: 'SOC 2',
      text: $localize`:@@featureSpirde-dc-std-soc2:An auditor's report instead of a certificate. Type II shows whether the security measures worked over a period of months.`,
    },
    {
      icon: 'building-check',
      title: 'EN 50600',
      text: $localize`:@@featureSpirde-dc-std-50600:The European standard for the building itself. Classes describe how well power, cooling and access are protected.`,
    },
    {
      icon: 'lightning-charge',
      title: 'ISO 50001',
      text: $localize`:@@featureSpirde-dc-std-50001:The standard for energy management. It asks an operator to measure its use of energy and to improve it step by step.`,
    },
  ];

  readonly duties = [
    {
      part: 'building',
      title: $localize`:@@featureSpirde-dc-duty-provider:The provider looks after the building`,
      points: [
        $localize`:@@featureSpirde-dc-duty-provider-1:Entry, cameras and locked racks`,
        $localize`:@@featureSpirde-dc-duty-provider-2:Power, cooling and fire protection`,
        $localize`:@@featureSpirde-dc-duty-provider-3:Hardware and network connection`,
      ],
    },
    {
      part: 'server',
      title: $localize`:@@featureSpirde-dc-duty-spirde:Our platform looks after your server`,
      points: [
        $localize`:@@featureSpirde-dc-duty-spirde-1:Security updates and virus scans`,
        $localize`:@@featureSpirde-dc-duty-spirde-2:Firewall and encrypted private networks`,
        $localize`:@@featureSpirde-dc-duty-spirde-3:Monitoring and applications`,
      ],
    },
  ] as const;

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-dc-meta-title:Data center standards and certificates`,
      description: $localize`:@@featureSpirde-dc-meta-description:What ISO/IEC 27001, SOC 2 and EN 50600 say about a data center, and where the cloud providers behind your managed server publish their proof.`,
      keywords: $localize`:@@featureSpirde-dc-meta-keywords:data center standards, ISO 27001 hosting, SOC 2, EN 50600, certified data center`,
    });
  }
}
