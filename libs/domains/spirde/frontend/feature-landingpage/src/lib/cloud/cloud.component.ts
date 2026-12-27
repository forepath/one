import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdeChoiceIllustrationComponent } from '../illustrations/choice-illustration/choice-illustration.component';
import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import type { SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';
import { SpirdeShowcaseComponent } from '../shared/showcase/showcase.component';
import { SpirdeStepsComponent } from '../shared/steps/steps.component';

import { SpirdeCloudBuilderComponent } from './cloud-builder/cloud-builder.component';

@Component({
  selector: 'framework-spirde-cloud',
  standalone: true,
  imports: [
    FpcButtonComponent,
    RouterModule,
    SpirdeChoiceIllustrationComponent,
    SpirdeCloudBuilderComponent,
    SpirdeCtaComponent,
    SpirdePageHeroComponent,
    SpirdeShowcaseComponent,
    SpirdeStepsComponent,
  ],
  templateUrl: './cloud.component.html',
  styleUrl: './cloud.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeCloudComponent {
  readonly next: readonly SpirdeFeature[] = [
    {
      icon: 'box-arrow-up-right',
      title: $localize`:@@featureSpirde-cloud-next-take:Your selection comes along`,
      text: $localize`:@@featureSpirde-cloud-next-take-text:The portal opens the order with the plan, server and functions you picked here. Check it, create an account and order.`,
    },
    {
      icon: 'hdd-stack',
      title: $localize`:@@featureSpirde-cloud-next-setup:The server sets itself up`,
      text: $localize`:@@featureSpirde-cloud-next-setup-text:Operating system, network and managed features follow without your help. You watch the progress in the portal.`,
    },
    {
      icon: 'plus-slash-minus',
      title: $localize`:@@featureSpirde-cloud-next-change:Change it later`,
      text: $localize`:@@featureSpirde-cloud-next-change-text:Add or remove functions on the running server, as far as the plan offers them.`,
    },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-cloud-meta-title:Cloud builder: managed servers with live prices`,
      description: $localize`:@@featureSpirde-cloud-meta-description:Put your managed server together: plan, provider, location, size and features, in our cloud or your own. See the price right away, without an account.`,
      keywords: $localize`:@@featureSpirde-cloud-meta-keywords:managed cloud, managed server price, cloud price calculator, bring your own cloud`,
    });
  }
}
