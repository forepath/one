import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdeAutomationIllustrationComponent } from '../illustrations/automation-illustration/automation-illustration.component';
import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';
import { SpirdeShowcaseComponent } from '../shared/showcase/showcase.component';
import { SpirdeStepsComponent } from '../shared/steps/steps.component';

@Component({
  selector: 'framework-spirde-how-it-works',
  standalone: true,
  imports: [
    FpcButtonComponent,
    RouterModule,
    SpirdeAutomationIllustrationComponent,
    SpirdeCtaComponent,
    SpirdeFeatureGridComponent,
    SpirdePageHeroComponent,
    SpirdeShowcaseComponent,
    SpirdeStepsComponent,
  ],
  templateUrl: './how-it-works.component.html',
  styleUrl: './how-it-works.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeHowItWorksComponent {
  readonly steps: readonly SpirdeFeature[] = [
    {
      icon: 'sliders',
      title: $localize`:@@featureSpirde-how-s-build:You put your cloud together`,
      text: $localize`:@@featureSpirde-how-s-build-text:Pick a plan, a location and a server size, in our cloud or in your own provider account. You see the price while you choose.`,
      link: { label: $localize`:@@featureSpirde-how-s-build-link:Open the cloud builder`, routerLink: '/cloud' },
    },
    {
      icon: 'hdd-stack',
      title: $localize`:@@featureSpirde-how-s-setup:The platform sets it up`,
      text: $localize`:@@featureSpirde-how-s-setup-text:It creates the server, installs the operating system and switches on the functions you ordered. You can follow the progress in the portal.`,
    },
    {
      icon: 'arrow-repeat',
      title: $localize`:@@featureSpirde-how-s-run:The routine runs`,
      text: $localize`:@@featureSpirde-how-s-run-text:Updates, virus scans and measurements follow your schedule. If something needs attention, you get a notification.`,
      link: { label: $localize`:@@featureSpirde-how-s-run-link:See the managed features`, routerLink: '/features' },
    },
    {
      icon: 'window-stack',
      title: $localize`:@@featureSpirde-how-s-control:You stay in control`,
      text: $localize`:@@featureSpirde-how-s-control-text:Install applications, change the firewall or add another server in the portal. If you need help, you talk to us directly.`,
    },
  ];

  readonly principles: readonly SpirdeFeature[] = [
    {
      icon: 'gear-wide-connected',
      title: $localize`:@@featureSpirde-how-p-automate:Automate the routine`,
      text: $localize`:@@featureSpirde-how-p-automate-text:If a task comes back every week, a machine does it. It does not forget, and it costs you nothing extra.`,
    },
    {
      icon: 'eye',
      title: $localize`:@@featureSpirde-how-p-show:Show everything`,
      text: $localize`:@@featureSpirde-how-p-show-text:You see the same state of your service that we see: usage, updates, findings, invoices.`,
    },
    {
      icon: 'door-open',
      title: $localize`:@@featureSpirde-how-p-open:Leave the door open`,
      text: $localize`:@@featureSpirde-how-p-open-text:Open technology and, if you like, servers in your own account. You stay because it works.`,
    },
    {
      icon: 'person',
      title: $localize`:@@featureSpirde-how-p-people:People where it matters`,
      text: $localize`:@@featureSpirde-how-p-people-text:Automation frees up time for real questions. You talk to the people who build the platform.`,
    },
  ];

  readonly promises = [
    $localize`:@@featureSpirde-how-no-1:Hide prices behind a contact form`,
    $localize`:@@featureSpirde-how-no-2:Offer fewer features because the server is in your account`,
    $localize`:@@featureSpirde-how-no-3:Promise what the platform cannot do yet`,
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-how-meta-title:How it works: managed hosting by Spirde`,
      description: $localize`:@@featureSpirde-how-meta-description:From the order to everyday operation: how Spirde sets up and looks after your servers, and why automation makes managed hosting cheaper.`,
      keywords: $localize`:@@featureSpirde-how-meta-keywords:how managed hosting works, managed service provider Germany, automated managed hosting`,
    });
  }
}
