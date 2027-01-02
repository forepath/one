import { addHtmlAdditions, clearHtmlAdditions, registerHtmlAddition } from './html-additions';

describe('html additions', () => {
  afterEach(() => clearHtmlAdditions());

  it('are put into the head, and asked again for each page', () => {
    let calls = 0;

    expect(addHtmlAdditions('<head></head>')).toBe('<head></head>');

    registerHtmlAddition(() => `<meta content="$& ${++calls}">`);

    expect(addHtmlAdditions('<head></head>')).toBe('<head><meta content="$& 1"></head>');
    expect(addHtmlAdditions('<head></head>')).toBe('<head><meta content="$& 2"></head>');
  });
});
