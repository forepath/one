import { TestBed } from '@angular/core/testing';
import { AdminInventoryService, ServicePlansService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { InventoryArticleImagesComponent } from './inventory-article-images.component';

describe('InventoryArticleImagesComponent', () => {
  const image = {
    id: 'img-1',
    fileName: 'cover.png',
    contentType: 'image/png',
    byteSize: 3,
    altText: null,
    position: 0,
    createdAt: '2026-12-01T00:00:00Z',
  };
  const inventory = {
    listArticleImages: jest.fn(() => of([{ ...image, articleId: 'a1' }])),
    articleImageContent: jest.fn(() => of(new Blob(['png']))),
    updateArticleImage: jest.fn(() => of([])),
  };
  const plans = {
    listPlanImages: jest.fn(() => of([{ ...image, planId: 'p1' }])),
    planImageContent: jest.fn(() => of(new Blob(['png']))),
    updatePlanImage: jest.fn(() => of([])),
  };

  function create(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({
      imports: [InventoryArticleImagesComponent],
      providers: [
        { provide: AdminInventoryService, useValue: inventory },
        { provide: ServicePlansService, useValue: plans },
      ],
    });
    const fixture = TestBed.createComponent(InventoryArticleImagesComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => jest.clearAllMocks());

  it('manages article pictures by default', () => {
    create({ articleId: 'a1' });

    expect(inventory.listArticleImages).toHaveBeenCalledWith('a1');
    expect(inventory.articleImageContent).toHaveBeenCalledWith('a1', 'img-1');
    expect(plans.listPlanImages).not.toHaveBeenCalled();
  });

  it('manages plan pictures through the plan endpoints', () => {
    const fixture = create({ articleId: 'p1', kind: 'plan' });

    expect(plans.listPlanImages).toHaveBeenCalledWith('p1');
    expect(plans.planImageContent).toHaveBeenCalledWith('p1', 'img-1');
    expect(inventory.listArticleImages).not.toHaveBeenCalled();

    fixture.componentInstance.openAltText(fixture.componentInstance.images()[0]);
    fixture.componentInstance.altText = ' Rack ';
    fixture.componentInstance.saveAltText();

    expect(plans.updatePlanImage).toHaveBeenCalledWith('p1', 'img-1', { altText: 'Rack' });
    expect(fixture.componentInstance.confirmMessage()).toContain('plan');
  });
});
