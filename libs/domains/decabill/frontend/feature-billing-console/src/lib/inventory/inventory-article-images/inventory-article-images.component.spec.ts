import { signal } from '@angular/core';
import { fakeAsync, flush, TestBed, tick } from '@angular/core/testing';
import { AdminInventoryService, ServicePlansService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { InventoryArticleImagesComponent } from './inventory-article-images.component';

describe('InventoryArticleImagesComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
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
    updateArticleImage: jest.fn((): unknown => of([])),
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
        { provide: NotifyService, useValue: notify },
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

  it('swaps the delete confirmation with the host modal and brings the host back afterwards', fakeAsync(() => {
    const hostOpen = signal(true);
    const fixture = create({ articleId: 'p1', kind: 'plan', hostModalOpen: hostOpen });
    const component = fixture.componentInstance;

    component.askDelete(component.images()[0]);

    expect(hostOpen()).toBe(false);
    expect(component.confirmOpen()).toBe(false);

    tick(200);

    expect(component.confirmOpen()).toBe(true);

    component.confirmOpen.set(false);
    component.onOverlayOpenChange(false);
    flush();

    expect(hostOpen()).toBe(true);
  }));

  it('opens its dialogs directly without a host modal', fakeAsync(() => {
    const fixture = create({ articleId: 'a1' });
    const component = fixture.componentInstance;

    component.askDelete(component.images()[0]);
    flush();

    expect(component.confirmOpen()).toBe(true);
  }));

  it('toasts a failed picture action on a page', () => {
    const fixture = create({ articleId: 'a1' });
    const component = fixture.componentInstance;

    inventory.updateArticleImage.mockReturnValueOnce(throwError(() => new Error('Locked')));
    component.openAltText(component.images()[0]);
    component.saveAltText();

    expect(notify.error).toHaveBeenCalledWith('Locked');
    expect(component.error()).toBeNull();
  });

  it('keeps a failed picture action inline inside a host modal', () => {
    const fixture = create({ articleId: 'a1', hostModalOpen: signal(true) });
    const component = fixture.componentInstance;

    inventory.updateArticleImage.mockReturnValueOnce(throwError(() => new Error('Locked')));
    component.openAltText(component.images()[0]);
    component.saveAltText();

    expect(notify.error).not.toHaveBeenCalled();
    expect(component.error()).toBe('Locked');
  });
});
