import { hashMailbox, mailboxOf } from './alert-address.utils';

describe('mailboxes', () => {
  it.each([
    [' A+x@Example.com. ', 'a@example.com'],
    ['j.doe+1@googlemail.com', 'jdoe@gmail.com'],
    ['j.doe@example.com', 'j.doe@example.com'],
  ])('counts %s as %s', (email, mailbox) => {
    expect(mailboxOf(email)).toBe(mailbox);
  });

  it('are counted per tenant and never readable', () => {
    const hash = hashMailbox('acme', 'a@example.com');

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashMailbox('acme', 'A+b@example.com')).toBe(hash);
    expect(hashMailbox('other', 'a@example.com')).not.toBe(hash);
  });
});
