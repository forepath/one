import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AuthService,
  IdentityAppsFacade,
  revokeOwnAppGrantFailure,
  revokeOwnAppGrantSuccess,
  type IdentityAppGrantResponseDto,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { provideMockActions } from '@ngrx/effects/testing';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { IdentityAuthorizedAppsComponent } from './authorized-apps.component';

const grant = (id: string, appName: string): IdentityAppGrantResponseDto => ({
  id,
  appId: `app-${id}`,
  appName,
  appDescription: null,
  userId: 'u1',
  userEmail: 'u@example.com',
  consentedScopes: ['tickets:read'],
  scopes: ['tickets:read'],
  needsReauthorization: false,
  sessionCount: 1,
  lastUsedAt: null,
  createdAt: '2026-11-05T00:00:00.000Z',
  updatedAt: '2026-11-05T00:00:00.000Z',
});

describe('IdentityAuthorizedAppsComponent', () => {
  let fixture: ComponentFixture<IdentityAuthorizedAppsComponent>;
  let facade: Record<string, unknown>;
  let actions$: Subject<unknown>;
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock };
  let revokeOwnAppGrant: jest.Mock;

  beforeEach(async () => {
    actions$ = new Subject();
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn() };
    revokeOwnAppGrant = jest.fn((id: string) => (id === 'g2' ? throwError(() => new Error('nope')) : of(undefined)));
    facade = {
      ownGrants$: new BehaviorSubject([grant('g1', 'Ticket Sync'), grant('g2', 'Billing Export')]),
      ownGrantsLoading$: new BehaviorSubject(false),
      ownGrantsRevoking$: new BehaviorSubject(false),
      ownGrantsError$: new BehaviorSubject(null),
      loadOwnGrants: jest.fn(),
      revokeOwnGrant: jest.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [IdentityAuthorizedAppsComponent],
      providers: [
        { provide: IdentityAppsFacade, useValue: facade },
        { provide: AuthService, useValue: { revokeOwnAppGrant } },
        { provide: NotifyService, useValue: notify },
        provideMockActions(() => actions$),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(IdentityAuthorizedAppsComponent);
    fixture.detectChanges();
  });

  it('loads the own grants', () => {
    expect(facade['loadOwnGrants']).toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Ticket Sync');
  });

  it('toasts the outcome of a single revocation', () => {
    actions$.next(revokeOwnAppGrantSuccess({ grantId: 'g1' }));
    actions$.next(revokeOwnAppGrantFailure({ error: 'denied' }));

    expect(notify.success).toHaveBeenCalledWith('Access revoked.');
    expect(notify.error).toHaveBeenCalledWith('denied');
  });

  it('reports a bulk revocation as one result toast and keeps failed rows selected', async () => {
    const component = fixture.componentInstance;

    component.selectedIds.set(['g1', 'g2']);
    await component.onConfirmBulkRevoke();

    expect(revokeOwnAppGrant).toHaveBeenCalledTimes(2);
    expect(notify.result).toHaveBeenCalledWith(expect.objectContaining({ tone: 'warning' }));
    expect(component.selectedIds()).toEqual(['g2']);
    expect(facade['loadOwnGrants']).toHaveBeenCalledTimes(2);
  });
});
