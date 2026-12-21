import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VcsFacade } from '@forepath/agenstra/frontend/data-access-agent-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import { GitManagerComponent } from './git-manager.component';

describe('GitManagerComponent', () => {
  let fixture: ComponentFixture<GitManagerComponent>;
  let facade: Record<string, unknown>;
  let notify: { error: jest.Mock };

  beforeEach(async () => {
    jest.useFakeTimers();
    notify = { error: jest.fn() };
    facade = {
      status$: new BehaviorSubject(null),
      currentBranch$: new BehaviorSubject('main'),
      loadingStatus$: new BehaviorSubject(false),
      staging$: new BehaviorSubject(false),
      unstaging$: new BehaviorSubject(false),
      committing$: new BehaviorSubject(false),
      pushing$: new BehaviorSubject(false),
      pulling$: new BehaviorSubject(false),
      fetching$: new BehaviorSubject(false),
      error$: new BehaviorSubject<string | null>(null),
      loadStatus: jest.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [GitManagerComponent],
      providers: [
        { provide: VcsFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
      ],
    })
      .overrideComponent(GitManagerComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    fixture = TestBed.createComponent(GitManagerComponent);
    fixture.componentRef.setInput('clientId', 'client-1');
    fixture.componentRef.setInput('agentId', 'agent-1');
    fixture.detectChanges();
  });

  afterEach(() => jest.useRealTimers());

  const subject = <T>(key: string) => facade[key] as BehaviorSubject<T>;

  it('toasts a failed push with its reason and keeps the 2 s button state', () => {
    subject<boolean>('pushing$').next(true);
    subject<string | null>('error$').next('Remote rejected the push');
    subject<boolean>('pushing$').next(false);

    expect(notify.error).toHaveBeenCalledWith('Remote rejected the push', { title: 'Push failed' });

    const pushError = () => (fixture.componentInstance as unknown as { pushError: () => boolean }).pushError();

    expect(pushError()).toBe(true);
    jest.advanceTimersByTime(2000);
    expect(pushError()).toBe(false);
  });

  it('toasts a failed commit (no other feedback existed)', () => {
    subject<boolean>('committing$').next(true);
    subject<string | null>('error$').next('Nothing to commit');
    subject<boolean>('committing$').next(false);

    expect(notify.error).toHaveBeenCalledWith('Nothing to commit');
  });

  it('does not toast a successful pull', () => {
    subject<boolean>('pulling$').next(true);
    subject<boolean>('pulling$').next(false);

    expect(notify.error).not.toHaveBeenCalled();
  });
});
