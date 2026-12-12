import { TestBed } from '@angular/core/testing';
import { ServicePlansService, ShopService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { CartArticleThumbnailComponent } from './cart-article-thumbnail.component';

describe('CartArticleThumbnailComponent', () => {
  const plansService = { planImageContent: jest.fn(() => of(new Blob(['plan']))) };
  const shopService = { getArticleImage: jest.fn(() => of(new Blob(['article']))) };

  function create(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({
      imports: [CartArticleThumbnailComponent],
      providers: [
        { provide: ServicePlansService, useValue: plansService },
        { provide: ShopService, useValue: shopService },
      ],
    });
    const fixture = TestBed.createComponent(CartArticleThumbnailComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => jest.clearAllMocks());

  it('loads an article picture', () => {
    create({ articleId: 'a1', imageId: 'img-a' });

    expect(shopService.getArticleImage).toHaveBeenCalledWith('a1', 'img-a');
  });

  it('loads a plan picture for plan lines', () => {
    create({ kind: 'plan', planId: 'p1', imageId: 'img-p' });

    expect(plansService.planImageContent).toHaveBeenCalledWith('p1', 'img-p');
    expect(shopService.getArticleImage).not.toHaveBeenCalled();
  });

  it('shows the plan icon for plan lines without a picture', () => {
    const fixture = create({ kind: 'plan', planId: 'p1', imageId: null });

    expect(plansService.planImageContent).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.bi-hdd-stack')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.bi-box-seam')).toBeNull();
  });
});
