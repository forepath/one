import {
  acceptAdminOffer,
  acceptAdminOfferFailure,
  declineAdminOffer,
  declineAdminOfferSuccess,
  archiveAdminOfferSuccess,
  clearAdminOffersMutationError,
  createAdminOfferSuccess,
  loadAdminOffersFailure,
  loadAdminOffersSuccess,
  loadAdminOfferStatisticsSuccess,
  sendAdminOffer,
  sendAdminOfferFailure,
  sendAdminOfferSuccess,
  issueAdminOfferHeldInvoice,
  sendAdminOfferConfirmation,
  sendAdminOfferConfirmationSuccess,
  updateAdminOfferHeldInvoiceFailure,
  updateAdminOfferHeldInvoiceSuccess,
} from './admin-offers.actions';
import { adminOffersReducer, initialAdminOffersState } from './admin-offers.reducer';

describe('adminOffersReducer', () => {
  const offer = {
    id: 'offer-1',
    userId: 'user-1',
    status: 'draft',
    currency: 'EUR',
    totalGross: 100,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  } as const;

  it('stores loaded offers and statistics', () => {
    let state = adminOffersReducer(initialAdminOffersState, loadAdminOffersSuccess({ offers: [offer], total: 1 }));

    state = adminOffersReducer(
      state,
      loadAdminOfferStatisticsSuccess({
        statistics: {
          draftCount: 1,
          pendingCount: 0,
          pendingGross: 0,
          acceptedCount: 0,
          acceptedGross: 0,
          declinedCount: 0,
          expiredCount: 0,
          revokedCount: 0,
          series: [],
          from: '2024-01-01',
          to: '2024-01-31',
          groupBy: 'day',
        },
      }),
    );

    expect(state.offers).toEqual([offer]);
    expect(state.statistics?.draftCount).toBe(1);
  });

  it('tracks create and archive lifecycle', () => {
    const created = adminOffersReducer(initialAdminOffersState, createAdminOfferSuccess({ offer: offer as never }));

    expect(created.offers[0]).toEqual(offer);

    const archived = adminOffersReducer(
      created,
      archiveAdminOfferSuccess({ offer: { ...offer, status: 'archived' } as never }),
    );

    expect(archived.offers[0].status).toBe('archived');
  });

  it('tracks the send lifecycle (sending flag, upsert, error)', () => {
    const loaded = adminOffersReducer(
      initialAdminOffersState,
      loadAdminOffersSuccess({ offers: [{ ...offer, status: 'archived', sentAt: null, canSend: true }], total: 1 }),
    );
    const sending = adminOffersReducer(loaded, sendAdminOffer({ id: 'offer-1' }));

    expect(sending.sending).toBe(true);

    const sent = adminOffersReducer(
      sending,
      sendAdminOfferSuccess({
        offer: { ...offer, status: 'archived', sentAt: '2026-11-21T10:00:00Z', canSend: false } as never,
      }),
    );

    expect(sent.sending).toBe(false);
    expect(sent.offers[0]).toEqual(expect.objectContaining({ sentAt: '2026-11-21T10:00:00Z', canSend: false }));

    const failed = adminOffersReducer(sending, sendAdminOfferFailure({ error: 'no billing email' }));

    expect(failed).toEqual(expect.objectContaining({ sending: false, error: null, mutationError: 'no billing email' }));
  });

  it('tracks recording the customer answer (responding flag, upsert, error)', () => {
    const loaded = adminOffersReducer(
      initialAdminOffersState,
      loadAdminOffersSuccess({
        offers: [{ ...offer, status: 'archived', canAccept: true, canDecline: true }],
        total: 1,
      }),
    );
    const responding = adminOffersReducer(loaded, acceptAdminOffer({ id: 'offer-1' }));

    expect(responding.responding).toBe(true);
    expect(adminOffersReducer(loaded, declineAdminOffer({ id: 'offer-1' })).responding).toBe(true);

    const declined = adminOffersReducer(
      responding,
      declineAdminOfferSuccess({
        offer: { ...offer, status: 'declined', canAccept: false, canDecline: false } as never,
      }),
    );

    expect(declined.responding).toBe(false);
    expect(declined.offers[0]).toEqual(expect.objectContaining({ status: 'declined', canAccept: false }));

    const failed = adminOffersReducer(responding, acceptAdminOfferFailure({ error: 'Offer has expired' }));

    expect(failed).toEqual(
      expect.objectContaining({ responding: false, error: null, mutationError: 'Offer has expired' }),
    );
  });

  it('tracks confirmation sends and held invoice actions and upserts the returned offer', () => {
    const loaded = { ...initialAdminOffersState, offers: [offer as never] };
    const sending = adminOffersReducer(loaded, sendAdminOfferConfirmation({ id: 'offer-1' }));

    expect(sending.sending).toBe(true);

    const sent = adminOffersReducer(
      sending,
      sendAdminOfferConfirmationSuccess({
        offer: { ...offer, status: 'accepted', confirmationSentAt: '2026-12-16T10:00:00Z' } as never,
      }),
    );

    expect(sent.sending).toBe(false);
    expect(sent.offers[0]).toEqual(expect.objectContaining({ confirmationSentAt: '2026-12-16T10:00:00Z' }));

    const invoicing = adminOffersReducer(sent, issueAdminOfferHeldInvoice({ id: 'offer-1', invoiceId: 'inv-1' }));

    expect(invoicing.invoicing).toBe(true);
    expect(adminOffersReducer(invoicing, updateAdminOfferHeldInvoiceFailure({ error: 'boom' }))).toEqual(
      expect.objectContaining({ invoicing: false, error: null, mutationError: 'boom' }),
    );
    expect(
      adminOffersReducer(
        invoicing,
        updateAdminOfferHeldInvoiceSuccess({ offer: { ...offer, status: 'accepted', heldInvoices: [] } as never }),
      ).invoicing,
    ).toBe(false);
  });

  it('keeps load errors and mutation errors apart', () => {
    const loadFailed = adminOffersReducer(initialAdminOffersState, loadAdminOffersFailure({ error: 'load failed' }));
    const sending = adminOffersReducer(loadFailed, sendAdminOffer({ id: 'offer-1' }));

    // A mutation leaves the page-level load error alone ...
    expect(sending).toEqual(expect.objectContaining({ error: 'load failed', mutationError: null }));

    const failed = adminOffersReducer(sending, sendAdminOfferFailure({ error: 'no billing email' }));

    // ... and its failure never shows up as a load error.
    expect(failed).toEqual(expect.objectContaining({ error: 'load failed', mutationError: 'no billing email' }));
    expect(adminOffersReducer(failed, sendAdminOffer({ id: 'offer-1' })).mutationError).toBeNull();
    expect(adminOffersReducer(failed, clearAdminOffersMutationError())).toEqual(
      expect.objectContaining({ error: 'load failed', mutationError: null }),
    );
  });
});
