import { resolveNovncRfb, type NovncRfbConstructor } from './load-novnc-rfb';

describe('resolveNovncRfb', () => {
  const RFB = function RFB() {
    // constructor stand-in
  } as unknown as NovncRfbConstructor;

  it('accepts a module whose default export is the class', () => {
    expect(resolveNovncRfb({ default: RFB })).toBe(RFB);
  });

  // Angular 22's esbuild exposes the whole CommonJS module.exports as `default`.
  it('accepts a module whose default export is the CommonJS exports object', () => {
    expect(resolveNovncRfb({ default: { default: RFB } })).toBe(RFB);
  });

  it('fails clearly when no class is found', () => {
    expect(() => resolveNovncRfb({ default: {} })).toThrow('noVNC RFB class not found');
  });
});
