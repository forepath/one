import { HtmlPdfRendererService } from './html-pdf-renderer.service';

const pdfMock = jest.fn();
const setContentMock = jest.fn();
const routeMock = jest.fn();
const newPageMock = jest.fn();
const closeContextMock = jest.fn();
const newContextMock = jest.fn();
const closeBrowserMock = jest.fn();
const launchMock = jest.fn();

jest.mock('playwright', () => ({
  chromium: {
    launch: (...args: unknown[]) => launchMock(...args),
  },
}));

describe('HtmlPdfRendererService', () => {
  let service: HtmlPdfRendererService;

  beforeEach(() => {
    jest.clearAllMocks();
    pdfMock.mockResolvedValue(Buffer.from('pdf-bytes'));
    setContentMock.mockResolvedValue(undefined);
    routeMock.mockResolvedValue(undefined);
    newPageMock.mockResolvedValue({
      route: routeMock,
      setContent: setContentMock,
      pdf: pdfMock,
    });
    closeContextMock.mockResolvedValue(undefined);
    newContextMock.mockResolvedValue({ newPage: newPageMock, close: closeContextMock });
    closeBrowserMock.mockResolvedValue(undefined);
    launchMock.mockResolvedValue({
      newContext: newContextMock,
      close: closeBrowserMock,
    });
    service = new HtmlPdfRendererService();
  });

  it('renders HTML to PDF via Playwright without JavaScript', async () => {
    const result = await service.renderHtmlToPdf('<html><body>Invoice</body></html>');

    expect(launchMock).toHaveBeenCalledWith({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
    expect(newContextMock).toHaveBeenCalledWith({ javaScriptEnabled: false });
    expect(routeMock).toHaveBeenCalledWith('**/*', expect.any(Function));
    expect(setContentMock).toHaveBeenCalledWith('<html><body>Invoice</body></html>', { waitUntil: 'networkidle' });
    expect(pdfMock).toHaveBeenCalledWith({
      format: 'A4',
      printBackground: true,
      margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
    });
    expect(closeContextMock).toHaveBeenCalled();
    expect(result).toEqual(new Uint8Array(Buffer.from('pdf-bytes')));
  });

  it('aborts requests outside the network policy and lets allowed ones through', async () => {
    await service.renderHtmlToPdf('<html></html>');

    const handler = routeMock.mock.calls[0][1] as (route: unknown) => Promise<void>;
    const route = (url: string) => ({
      request: () => ({ url: () => url }),
      continue: jest.fn().mockResolvedValue(undefined),
      abort: jest.fn().mockResolvedValue(undefined),
    });
    const internal = route('http://169.254.169.254/latest/meta-data/');
    const font = route('https://fonts.gstatic.com/s/font.woff2');

    await handler(internal);
    await handler(font);

    expect(internal.abort).toHaveBeenCalledWith('blockedbyclient');
    expect(internal.continue).not.toHaveBeenCalled();
    expect(font.continue).toHaveBeenCalled();
  });

  it('reuses the browser instance across renders', async () => {
    await service.renderHtmlToPdf('<html></html>');
    await service.renderHtmlToPdf('<html></html>');

    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(newContextMock).toHaveBeenCalledTimes(2);
  });

  it('closes the browser on module destroy', async () => {
    await service.renderHtmlToPdf('<html></html>');
    await service.onModuleDestroy();

    expect(closeBrowserMock).toHaveBeenCalled();
  });
});
