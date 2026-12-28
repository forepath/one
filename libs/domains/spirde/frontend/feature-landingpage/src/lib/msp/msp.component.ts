import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { COMPARE_NAV_ITEMS } from '../container/nav-items';
import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';

/** Guide: what a managed service provider is, does and costs. */
@Component({
  selector: 'framework-spirde-msp',
  standalone: true,
  imports: [FpcButtonComponent, RouterModule, SpirdeCtaComponent, SpirdeFeatureGridComponent, SpirdePageHeroComponent],
  templateUrl: './msp.component.html',
  styleUrl: './msp.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeMspComponent {
  readonly comparisons = COMPARE_NAV_ITEMS.filter((item) => item.routerLink.startsWith('/compare/'));

  readonly tasks: readonly SpirdeFeature[] = [
    {
      icon: 'tools',
      title: $localize`:@@featureSpirde-msp-task-setup:Setup`,
      text: $localize`:@@featureSpirde-msp-task-setup-text:Install and configure servers, networks and software so that they are ready for work.`,
    },
    {
      icon: 'arrow-repeat',
      title: $localize`:@@featureSpirde-msp-task-care:Maintenance`,
      text: $localize`:@@featureSpirde-msp-task-care-text:Install updates, close security gaps and keep versions current.`,
    },
    {
      icon: 'activity',
      title: $localize`:@@featureSpirde-msp-task-watch:Monitoring`,
      text: $localize`:@@featureSpirde-msp-task-watch-text:Notice early when a system gets slow, full or fails.`,
    },
    {
      icon: 'shield-lock',
      title: $localize`:@@featureSpirde-msp-task-security:Security`,
      text: $localize`:@@featureSpirde-msp-task-security-text:Look after firewalls, access and protection against malware.`,
    },
    {
      icon: 'chat-dots',
      title: $localize`:@@featureSpirde-msp-task-advice:Advice`,
      text: $localize`:@@featureSpirde-msp-task-advice-text:Recommend what fits and what does not, before money is spent.`,
    },
    {
      icon: 'receipt',
      title: $localize`:@@featureSpirde-msp-task-billing:Predictable costs`,
      text: $localize`:@@featureSpirde-msp-task-billing-text:Turn changing effort into a regular price.`,
    },
  ];

  readonly fits = [
    $localize`:@@featureSpirde-msp-fit-1:You depend on servers, but running them is not your business.`,
    $localize`:@@featureSpirde-msp-fit-2:Updates and security checks keep getting postponed.`,
    $localize`:@@featureSpirde-msp-fit-3:The knowledge about your systems sits with one person.`,
    $localize`:@@featureSpirde-msp-fit-4:You want to know what your IT costs next month.`,
  ];
  readonly misfits = [
    $localize`:@@featureSpirde-msp-misfit-1:You have an operations team that enjoys this work and has time for it.`,
    $localize`:@@featureSpirde-msp-misfit-2:Your systems are so special that no standard applies to them.`,
    $localize`:@@featureSpirde-msp-misfit-3:You need someone on site every day.`,
  ];

  readonly questions = [
    $localize`:@@featureSpirde-msp-q-1:Which tasks are included, and which cost extra?`,
    $localize`:@@featureSpirde-msp-q-2:Who owns the servers, the data and the accounts?`,
    $localize`:@@featureSpirde-msp-q-3:Can I see for myself what is happening on my systems?`,
    $localize`:@@featureSpirde-msp-q-4:What is automated, and what does a person do?`,
    $localize`:@@featureSpirde-msp-q-5:How do I leave, and what do I take with me?`,
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-msp-meta-title:What is an MSP? Managed service providers explained`,
      description: $localize`:@@featureSpirde-msp-meta-description:What a managed service provider does, when one is worth it, what drives the price and which questions to ask before you sign.`,
      keywords: $localize`:@@featureSpirde-msp-meta-keywords:what is an MSP, managed service provider, managed hosting meaning, MSP cost`,
    });
  }
}
