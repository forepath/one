import {
  draftFieldsOf,
  draftOfFields,
  newPartyDraft,
  partyDraftInvalid,
  partyDraftsOf,
  partyInputOf,
  settingsDraftOf,
  settingsInputOf,
} from './document-drafts.utils';

describe('document detail model', () => {
  it('maps parties without replaced ones and back to the API input', () => {
    const drafts = partyDraftsOf({
      parties: [
        {
          kind: 'customer',
          action: 'sign',
          roleKey: 'client',
          userId: 'u1',
          name: 'A',
          email: 'a@x.de',
          company: null,
          signingOrder: 1,
          status: 'pending',
        },
        {
          kind: 'external',
          action: 'sign',
          roleKey: 'client',
          userId: null,
          name: 'Old',
          email: 'o@x.de',
          company: null,
          signingOrder: 1,
          status: 'replaced',
        },
      ],
    } as never);

    expect(drafts).toHaveLength(1);
    expect(partyInputOf(drafts[0])).toEqual({
      kind: 'customer',
      action: 'sign',
      roleKey: 'client',
      signingOrder: 1,
      userId: 'u1',
    });
    expect(
      partyInputOf({ ...drafts[0], kind: 'external', action: 'cc', name: ' Bob ', email: ' b@x.de ', company: '' }),
    ).toEqual({ kind: 'external', action: 'cc', roleKey: null, signingOrder: 1, name: 'Bob', email: 'b@x.de' });
    expect(
      partyInputOf({
        ...drafts[0],
        kind: 'external',
        name: 'Bob',
        email: 'b@x.de',
        address: ' Main St 1 \n\n 10115 Berlin ',
      }).addressLines,
    ).toEqual(['Main St 1', '10115 Berlin']);
  });

  it('starts a new party on the next free role', () => {
    const first = newPartyDraft([], ['client', 'provider']);

    expect(first).toEqual(expect.objectContaining({ kind: 'customer', action: 'sign', roleKey: 'client' }));
    expect(newPartyDraft([first], ['client', 'provider']).roleKey).toBe('provider');
    expect(newPartyDraft([], [])).toEqual(expect.objectContaining({ action: 'cc', roleKey: null }));
  });

  it('validates parties', () => {
    const base = {
      kind: 'external',
      action: 'sign',
      roleKey: 'a',
      userId: '',
      name: 'A',
      email: 'a@b.de',
      company: '',
      address: '',
      signingOrder: 1,
    } as const;

    expect(partyDraftInvalid(base)).toBe(false);
    expect(partyDraftInvalid({ ...base, email: 'nope' })).toBe(true);
    expect(partyDraftInvalid({ ...base, kind: 'customer' })).toBe(true);
  });

  it('maps settings with the expiry as a date', () => {
    const settings = settingsDraftOf({
      message: null,
      expiresAt: '2027-01-31T23:59:59.000Z',
      reminderFirstDays: 3,
      reminderIntervalDays: null,
      allowPaper: true,
      sharedWithCustomer: false,
    } as never);

    expect(settings.expiresOn).toBe('2027-01-31');
    expect(settingsInputOf({ ...settings, message: ' Hi ', expiresOn: '' })).toEqual({
      message: 'Hi',
      expiresAt: null,
      reminderFirstDays: 3,
      reminderIntervalDays: null,
      allowPaper: true,
      sharedWithCustomer: false,
    });
  });

  it('compares the parts of a draft one by one', () => {
    const draft = {
      title: 'Agreement',
      language: 'en',
      definition: { languages: ['en'], title: { en: 'Agreement' }, roles: [], blocks: [] },
      parties: [],
      settings: { message: 'Hello', allowPaper: true },
    } as never;
    const fields = draftFieldsOf(draft);

    expect(fields).toMatchObject({ title: 'Agreement', message: 'Hello', definition: { title: {} } });
    expect(draftOfFields({ ...fields, title: 'New' })).toEqual({
      ...(draft as object),
      title: 'New',
      definition: { languages: ['en'], title: { en: 'New' }, roles: [], blocks: [] },
    });
  });
});
