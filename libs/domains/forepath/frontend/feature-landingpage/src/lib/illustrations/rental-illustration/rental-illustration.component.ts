import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  LANDING_PRICE_EN,
  LandingPricePipe,
  SharedAppIllustrationComponent,
} from '@forepath/shared/frontend/feature-landingpage';

interface RentalItem {
  icon: string;
  name: string;
  meta: string;
  /** Monthly rate in EUR (converted into the visitor's currency). */
  rate: number;
  /** ForePath managed services folded into the same monthly rate. */
  service?: boolean;
}

/** Hardware rental scene: a topi checkout for a ForePath setup, from hardware to delivery. */
@Component({
  selector: 'framework-forepath-rental-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent, LandingPricePipe],
  templateUrl: './rental-illustration.component.html',
  styleUrl: './rental-illustration.component.scss',
})
export class RentalIllustrationComponent {
  /** English mock screen with whole amounts (`€512`) on every page language, converted into the visitor's currency. */
  protected readonly wholePrice = { ...LANDING_PRICE_EN, decimals: 0 };

  readonly label = input.required<string>();

  protected readonly steps = ['Hardware', 'Rental term', 'Company check', 'Delivery'];
  protected readonly activeStep = 1;
  protected readonly terms = [12, 24, 36];
  protected readonly activeTerm = 24;

  protected readonly items: readonly RentalItem[] = [
    { icon: 'bi-laptop', name: 'Business laptop', meta: '5 devices, 14 inch', rate: 195 },
    { icon: 'bi-hdd-rack', name: 'Rack server', meta: '1 device, 2 sockets', rate: 149 },
    { icon: 'bi-router', name: 'Network switch', meta: '2 devices, 24 ports', rate: 48 },
    {
      icon: 'bi-headset',
      name: 'ForePath managed services',
      meta: 'Monitoring, patching, support',
      rate: 120,
      service: true,
    },
  ];
}
