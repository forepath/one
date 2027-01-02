import { TestBed } from '@angular/core/testing';

import { createFrameTest } from '../../testing/frame.testing';

import { FrameSessionStore } from './frame-session.store';

describe('FrameSessionStore', () => {
  const create = (signInType?: string) => {
    const test = createFrameTest({ signInType });

    TestBed.configureTestingModule({ providers: [FrameSessionStore] });
    TestBed.inject(FrameSessionStore);

    return test;
  };

  it('loads and connects what a customer needs', () => {
    const { authentication, host, notificationCenter, actionCenter, updates } = create();

    expect(authentication.checkAuthentication).toHaveBeenCalledTimes(1);
    expect(authentication.loadTwoFactorStatus).toHaveBeenCalledTimes(1);
    expect(host.openSession).toHaveBeenCalledTimes(1);
    expect(notificationCenter.connect).toHaveBeenCalledTimes(1);
    expect(host.clearEmployee).toHaveBeenCalled();
    expect(actionCenter.connect).not.toHaveBeenCalled();
    expect(updates.loadStatus).not.toHaveBeenCalled();
  });

  it('adds the administration for those who may use it, and forgets it with the role', () => {
    const { mayAdministrate$, host, actionCenter, updates } = create();

    mayAdministrate$.next(true);
    expect(host.openAdministration).toHaveBeenCalledTimes(1);
    expect(host.loadEmployee).toHaveBeenCalledTimes(1);
    expect(updates.loadStatus).toHaveBeenCalledTimes(1);
    expect(actionCenter.connect).toHaveBeenCalledTimes(1);

    actionCenter.disconnect.mockClear();
    mayAdministrate$.next(false);
    expect(actionCenter.disconnect).toHaveBeenCalledTimes(1);
    expect(host.clearEmployee).toHaveBeenCalledTimes(2);
  });

  it('asks for no second factor and no employee without a password', () => {
    const { mayAdministrate$, authentication, host } = create('api-key');

    mayAdministrate$.next(true);
    expect(authentication.loadTwoFactorStatus).not.toHaveBeenCalled();
    expect(host.loadEmployee).not.toHaveBeenCalled();
  });

  it('forgets everything on sign-out and disconnects at the end', () => {
    const { isSignedIn$, host, notificationCenter, actionCenter } = create();

    isSignedIn$.next(false);
    expect(host.closeSession).toHaveBeenCalledTimes(1);
    expect(notificationCenter.disconnect).toHaveBeenCalledTimes(1);

    TestBed.resetTestingModule();
    expect(host.disconnect).toHaveBeenCalledTimes(1);
    expect(actionCenter.disconnect).toHaveBeenCalled();
    expect(notificationCenter.disconnect).toHaveBeenCalledTimes(2);
  });
});
