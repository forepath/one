import { webContext, webManifest } from './__fixtures__';
import { resolveOutputs, resolveValues } from './values';

describe('resolveValues', () => {
  const random = jest.fn((length: number) => 'R'.repeat(length));

  beforeEach(() => random.mockClear());

  it('generates, derives and validates values', () => {
    const result = resolveValues({
      manifest: webManifest(),
      context: webContext(),
      userValues: { ADMIN_EMAIL: 'ops@example.com' },
      random,
    });
    const values = Object.fromEntries(result.values);

    expect(result.issues).toEqual([]);
    expect(values['DB_PASSWORD']).toBe('R'.repeat(24));
    expect(values['PUBLIC_URL']).toBe('https://shop.abc.spirde.com');
    expect(values['DB_HOST']).toBe('as-shop-db');
    expect(values['DB_PASS']).toBe(values['DB_PASSWORD']);
    expect(values['LARGE_ONLY']).toBe('');
    expect(result.generated).toEqual(['DB_PASSWORD']);
    expect(result.userKeys).toEqual(['ADMIN_EMAIL']);
  });

  it('keeps generated values of earlier renders unless regenerated', () => {
    const base = { manifest: webManifest(), context: webContext(), userValues: { ADMIN_EMAIL: 'a@b.de' }, random };

    expect(
      Object.fromEntries(resolveValues({ ...base, previous: { DB_PASSWORD: 'kept' } }).values)['DB_PASSWORD'],
    ).toBe('kept');
    expect(
      Object.fromEntries(
        resolveValues({ ...base, previous: { DB_PASSWORD: 'kept' }, regenerate: new Set(['DB_PASSWORD']) }).values,
      )['DB_PASSWORD'],
    ).toBe('R'.repeat(24));
  });

  it('takes dependency values from the chosen installation', () => {
    const result = resolveValues({
      manifest: webManifest(),
      context: webContext({
        dependencies: { postgres: { mode: 'app', outputs: { HOST: 'as-db-postgres', PASSWORD: 'dep-secret' } } },
      }),
      userValues: { ADMIN_EMAIL: 'a@b.de' },
      random,
    });
    const values = Object.fromEntries(result.values);

    expect(values['DB_HOST']).toBe('as-db-postgres');
    expect(values['DB_PASS']).toBe('dep-secret');
  });

  it('reports missing, invalid, foreign and non-editable input', () => {
    const result = resolveValues({
      manifest: webManifest(),
      context: webContext(),
      userValues: { ADMIN_EMAIL: "x'@b.de", PUBLIC_URL: 'http://evil', NOPE: 'x', MODE: 'large' },
      random,
    });

    expect(result.issues).toEqual(
      expect.arrayContaining([
        { key: 'PUBLIC_URL', message: 'cannot be changed' },
        { key: 'NOPE', message: 'is not a setting of this application' },
        { key: 'ADMIN_EMAIL', message: 'may not contain single quotes or line breaks' },
        { key: 'LARGE_ONLY', message: 'is required' },
      ]),
    );
  });

  it('resolves outputs', () => {
    const manifest = webManifest();
    const context = webContext();
    const { values } = resolveValues({ manifest, context, userValues: { ADMIN_EMAIL: 'a@b.de' }, random });

    expect(resolveOutputs(manifest, context, values)).toEqual([
      { key: 'URL', value: 'https://shop.abc.spirde.com', secret: false },
    ]);
  });
});
