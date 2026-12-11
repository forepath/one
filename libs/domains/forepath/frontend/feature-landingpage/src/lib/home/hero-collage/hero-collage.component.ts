import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LandingPricePipe } from '@forepath/shared/frontend/feature-landingpage';

/**
 * Home hero facts: the lead figure across, two cards side by side, then the starting rate across.
 * Every fact is one the site states elsewhere (proof section, industries, About timeline, pricing),
 * so the cards never claim more than the pages behind them. The rate card links to the price list. The home hero places the group in its bottom-right corner.
 */
@Component({
  selector: 'framework-forepath-hero-collage',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LandingPricePipe],
  host: { class: 'forepath-hero-collage' },
  templateUrl: './hero-collage.component.html',
  styleUrl: './hero-collage.component.scss',
})
export class HeroCollageComponent {}
