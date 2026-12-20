import { ProjectEffortReportPdfTemplateService } from './project-effort-report-pdf-template.service';

describe('ProjectEffortReportPdfTemplateService', () => {
  const service = new ProjectEffortReportPdfTemplateService();
  const viewModel = {
    title: 'Arbeitsbericht',
    companyName: 'Forepath <GmbH>',
    projectName: 'Relaunch',
    rangeLabel: '01.06.2026, 10:00 – 15.06.2026, 20:00',
    invoiceNumber: 'INV-1',
    entries: [
      {
        period: '01.06.2026 10:00 – 11:30',
        duration: '1 Std. 30 Min.',
        description: 'Planung',
        ticket: '—',
        billingStatus: 'Abgerechnet',
      },
    ],
    totalDuration: '1 Std. 30 Min.',
    authenticityShortSha: 'abc123',
  };

  it('renders the labels in the report language', () => {
    const html = service.buildHtml({ ...viewModel, lang: 'de' });

    expect(html).toContain('<html lang="de">');
    expect(html).toContain('Projekt');
    expect(html).toContain('Zeitraum');
    expect(html).toContain('Rechnung');
    expect(html).toContain('Beschreibung');
    expect(html).toContain('Arbeitszeit gesamt');
    expect(html).toContain('Dokument-ID: abc123');
    expect(html).toContain('Forepath &lt;GmbH&gt;');
    expect(html).not.toContain('Total work');
  });

  it('falls back to English without a language', () => {
    const html = service.buildHtml({ ...viewModel, entries: [], trips: [] });

    expect(html).toContain('<html lang="en">');
    expect(html).toContain('No work or travel in this range.');
    expect(html).toContain('Document ID: abc123');
  });
});
