import { TestBed } from '@angular/core/testing';
import {
  ServicePlansService,
  ShopService,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { ServicePlanCoverComponent } from './service-plan-cover.component';

describe('ServicePlanCoverComponent', () => {
  const plansService = { planImageContent: jest.fn(() => of(new Blob(['plan'], { type: 'image/png' }))) };
  const shopService = { getArticleImage: jest.fn(() => of(new Blob(['article'], { type: 'image/png' }))) };

  function create(plan: Partial<ServicePlanResponse>) {
    TestBed.configureTestingModule({
      imports: [ServicePlanCoverComponent],
      providers: [
        { provide: ServicePlansService, useValue: plansService },
        { provide: ShopService, useValue: shopService },
      ],
    });
    const fixture = TestBed.createComponent(ServicePlanCoverComponent);

    fixture.componentRef.setInput('plan', { id: 'p1', name: 'Server S', ...plan });
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => jest.clearAllMocks());

  it('loads the own plan cover', () => {
    create({ images: [{ id: 'img-1', altText: 'Rack', contentType: 'image/png' }] });

    expect(plansService.planImageContent).toHaveBeenCalledWith('p1', 'img-1');
    expect(shopService.getArticleImage).not.toHaveBeenCalled();
  });

  it('loads the picture of an included article through the shop', () => {
    create({ images: [{ id: 'img-a', altText: null, contentType: 'image/png', articleId: 'a1' }] });

    expect(shopService.getArticleImage).toHaveBeenCalledWith('a1', 'img-a');
    expect(plansService.planImageContent).not.toHaveBeenCalled();
  });

  it('shows the plan icon without pictures', () => {
    const fixture = create({ images: [] });

    expect(plansService.planImageContent).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.bi-hdd-stack')).not.toBeNull();
  });
});
