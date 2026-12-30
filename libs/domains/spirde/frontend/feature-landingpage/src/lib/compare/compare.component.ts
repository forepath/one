import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { FpcButtonComponent, FpcTooltipComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';

import {
  COMPARE_DIMENSION_LABELS,
  COMPARE_DIMENSION_QUESTIONS,
  COMPARE_PAGES,
  SPIRDE_CELLS,
  SPIRDE_FOCUS,
} from './compare.data';
import { COMPARE_DIMENSIONS, type CompareRating } from './compare.model';

/** Comparison with one alternative; the route data carries its `slug`. */
@Component({
  selector: 'framework-spirde-compare',
  standalone: true,
  imports: [FpcButtonComponent, FpcTooltipComponent, RouterModule, SpirdePageHeroComponent],
  templateUrl: './compare.component.html',
  styleUrl: './compare.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeCompareComponent {
  private readonly slug = inject(ActivatedRoute).snapshot.data['slug'] as string;

  readonly page = COMPARE_PAGES.find((page) => page.slug === this.slug) ?? COMPARE_PAGES[0];
  readonly others = COMPARE_PAGES.filter((page) => page !== this.page);
  readonly spirdeFocus = SPIRDE_FOCUS;
  readonly rows = COMPARE_DIMENSIONS.map((dimension) => ({
    dimension: COMPARE_DIMENSION_LABELS[dimension],
    question: COMPARE_DIMENSION_QUESTIONS[dimension],
    spirde: SPIRDE_CELLS[dimension],
    other: this.page.cells[dimension],
  }));

  readonly ratings: Record<CompareRating, { icon: string; label: string }> = {
    good: { icon: 'check-circle-fill', label: $localize`:@@featureSpirde-compare-good:Good` },
    partial: { icon: 'dash-circle', label: $localize`:@@featureSpirde-compare-partial:Partly` },
    weak: { icon: 'x-circle', label: $localize`:@@featureSpirde-compare-weak:Weak` },
  };

  readonly legend = Object.values(this.ratings);

  constructor() {
    useSpirdePageMeta({
      title: this.page.metaTitle,
      description: this.page.metaDescription,
      keywords: this.page.metaKeywords,
    });
  }
}
