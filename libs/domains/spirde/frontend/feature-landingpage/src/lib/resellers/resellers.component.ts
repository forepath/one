import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { LocalizedSiteUrlPipe } from '@forepath/shared/frontend/util-meta';

import { SpirdeResellerIllustrationComponent } from '../illustrations/reseller-illustration/reseller-illustration.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';
import { SpirdeShowcaseComponent } from '../shared/showcase/showcase.component';
import { SpirdeStepsComponent } from '../shared/steps/steps.component';

/** For resellers and agencies: run an own MSP on Decabill, the platform behind Spirde. */
@Component({
  selector: 'framework-spirde-resellers',
  standalone: true,
  imports: [
    FpcButtonComponent,
    LocalizedSiteUrlPipe,
    RouterModule,
    SpirdeFeatureGridComponent,
    SpirdePageHeroComponent,
    SpirdeResellerIllustrationComponent,
    SpirdeShowcaseComponent,
    SpirdeStepsComponent,
  ],
  templateUrl: './resellers.component.html',
  styleUrl: './resellers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeResellersComponent {
  readonly included: readonly SpirdeFeature[] = [
    {
      icon: 'shop',
      title: $localize`:@@featureSpirde-res-i-shop:Shop and customer portal`,
      text: $localize`:@@featureSpirde-res-i-shop-text:Your customers order online and manage their servers, invoices and contracts themselves.`,
    },
    {
      icon: 'hdd-stack',
      title: $localize`:@@featureSpirde-res-i-setup:Servers at seven providers`,
      text: $localize`:@@featureSpirde-res-i-setup-text:New servers are set up automatically, in your accounts or in the account of your customer.`,
      link: { label: $localize`:@@featureSpirde-res-i-setup-link:See the providers`, routerLink: '/locations' },
    },
    {
      icon: 'percent',
      title: $localize`:@@featureSpirde-res-i-margin:Your own margin`,
      text: $localize`:@@featureSpirde-res-i-margin-text:Add a percentage or a fixed amount to the provider price. Your customers only see the final price.`,
    },
    {
      icon: 'shield-check',
      title: $localize`:@@featureSpirde-res-i-managed:Managed features`,
      text: $localize`:@@featureSpirde-res-i-managed-text:Updates, antivirus, backups, firewall, monitoring, alerts and applications: the same functions Spirde offers.`,
      link: { label: $localize`:@@featureSpirde-how-s-run-link:See the managed features`, routerLink: '/features' },
    },
    {
      icon: 'receipt',
      title: $localize`:@@featureSpirde-res-i-billing:Billing and accounting`,
      text: $localize`:@@featureSpirde-res-i-billing-text:Recurring invoices, e-invoices, online payment, reminders and a DATEV export.`,
    },
    {
      icon: 'palette',
      title: $localize`:@@featureSpirde-res-i-brand:Your brand`,
      text: $localize`:@@featureSpirde-res-i-brand-text:Your company, your logo and your colour on documents, your name in emails. The portal can get its own design, as ours did.`,
    },
  ];

  readonly options = [
    {
      name: $localize`:@@featureSpirde-res-o-self:Run it yourself`,
      price: $localize`:@@featureSpirde-res-o-self-price:No license fee`,
      text: $localize`:@@featureSpirde-res-o-self-text:For companies with less than €2 million in total finances per year.`,
      points: [
        $localize`:@@featureSpirde-res-o-self-1:Full platform with portal`,
        $localize`:@@featureSpirde-res-o-self-2:No license fee, you only pay for servers`,
        $localize`:@@featureSpirde-res-o-self-3:You install and update it yourself`,
      ],
    },
    {
      name: $localize`:@@featureSpirde-res-o-license:Run it with support`,
      price: $localize`:@@featureSpirde-res-o-license-price:Paid license`,
      text: $localize`:@@featureSpirde-res-o-license-text:For larger companies and everyone who wants a contact person.`,
      points: [
        $localize`:@@featureSpirde-res-o-license-1:Personal introduction`,
        $localize`:@@featureSpirde-res-o-license-2:Support by email and phone`,
        $localize`:@@featureSpirde-res-o-license-3:Runs on your own servers`,
      ],
    },
    {
      name: $localize`:@@featureSpirde-res-o-cloud:Decabill Cloud`,
      price: $localize`:@@featureSpirde-res-o-cloud-price:Monthly price`,
      text: $localize`:@@featureSpirde-res-o-cloud-text:For everyone who wants to sell and not run the platform.`,
      points: [
        $localize`:@@featureSpirde-res-o-cloud-1:We host and update the platform`,
        $localize`:@@featureSpirde-res-o-cloud-2:Nothing to install`,
        $localize`:@@featureSpirde-res-o-cloud-3:You take care of your customers`,
      ],
    },
  ];

  readonly steps = [
    {
      icon: 'play-circle',
      title: $localize`:@@featureSpirde-res-s-1:Start Decabill`,
      text: $localize`:@@featureSpirde-res-s-1-text:Install it on a managed server from Spirde, on your own server, or order it as a cloud service.`,
    },
    {
      icon: 'plug',
      title: $localize`:@@featureSpirde-res-s-2:Connect providers`,
      text: $localize`:@@featureSpirde-res-s-2-text:Enter the access keys of the cloud providers you want to sell.`,
    },
    {
      icon: 'tags',
      title: $localize`:@@featureSpirde-res-s-3:Create plans`,
      text: $localize`:@@featureSpirde-res-s-3-text:Choose server sizes, locations and functions, and set your margin.`,
    },
    {
      icon: 'shop',
      title: $localize`:@@featureSpirde-res-s-4:Open your shop`,
      text: $localize`:@@featureSpirde-res-s-4-text:Customers register and order. Setup and invoices run on their own.`,
    },
  ];

  readonly onSpirde = [
    { icon: 'hdd-stack', text: $localize`:@@featureSpirde-res-app-1:Server, updates and monitoring from us` },
    { icon: 'lock', text: $localize`:@@featureSpirde-res-app-2:Installed with HTTPS and generated passwords` },
    { icon: 'arrow-repeat', text: $localize`:@@featureSpirde-res-app-3:New versions from the signed catalog` },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-res-meta-title:White-label managed hosting: build your own MSP`,
      description: $localize`:@@featureSpirde-res-meta-description:Start your own managed service provider with Decabill, the platform behind Spirde: shop, portal, automatic setup and billing, no license fee to start.`,
      keywords: $localize`:@@featureSpirde-res-meta-keywords:start an MSP, MSP platform, hosting reseller, white label managed hosting, Decabill`,
    });
  }
}
