import { TestBed } from '@angular/core/testing';

import { createFrameTest } from '../../testing/frame.testing';

import { SidePanelsStore } from './side-panels.store';

describe('SidePanelsStore', () => {
  const create = () => {
    const test = createFrameTest();

    TestBed.configureTestingModule({ providers: [SidePanelsStore] });

    return { ...test, panels: TestBed.inject(SidePanelsStore) };
  };

  it('closes the others when one opens', () => {
    const { isCartOpen$, areTasksOpen$, areNotificationsOpen$, host, actionCenter, notificationCenter, panels } =
      create();

    isCartOpen$.next(true);
    expect(panels.isCartOpen()).toBe(true);
    areTasksOpen$.next(true);
    expect(host.closeCart).toHaveBeenCalledTimes(1);
    expect(panels.areTasksOpen()).toBe(true);

    isCartOpen$.next(false);
    areNotificationsOpen$.next(true);
    expect(actionCenter.setPanelOpen).toHaveBeenCalledWith(false);
    expect(notificationCenter.setPanelOpen).not.toHaveBeenCalled();
    expect(panels.areNotificationsOpen()).toBe(true);
  });

  it('keeps the cart closed on the checkout page', () => {
    const { isCartOpen$, host, openPage, panels } = create();

    isCartOpen$.next(true);
    openPage('/orders/checkout?x=1');
    expect(panels.isCartOpen()).toBe(false);
    expect(host.closeCart).toHaveBeenCalledTimes(1);
  });
});
