import { FINISHED_SCAN, OVERVIEW, SCAN_ID } from '../testing/antivirus.testing';

import { buildSidebarGroups, isSameSelection } from './antivirus-sidebar.utils';

describe('antivirus sidebar', () => {
  const overview = { ...OVERVIEW, scans: [FINISHED_SCAN] };
  const keys = (search: string): string[] => buildSidebarGroups(overview, search, 'en').map(({ key }) => key);

  it('lists all sections in their order', () => {
    const groups = buildSidebarGroups(overview, '', 'en');

    expect(groups.map(({ key }) => key)).toEqual(['status', 'scans', 'quarantine', 'schedule']);
    expect(groups[0].rows[0]).toMatchObject({ title: 'ClamAV', meta: 'Signatures 27500' });
    expect(groups[1].rows[0]).toMatchObject({ meta: 'Manually, Whole system', count: 1 });
    expect(groups[3].rows[0].meta).toBe('Off');
  });

  it('keeps the scans section without scans, but not in a search', () => {
    expect(buildSidebarGroups(OVERVIEW, '', 'en')[1]).toMatchObject({ key: 'scans', rows: [] });
    expect(buildSidebarGroups(OVERVIEW, 'zzz', 'en')).toEqual([]);
  });

  it('searches names, states and results', () => {
    expect(keys('clamav')).toEqual(['status']);
    expect(keys('INFECTED')).toEqual(['scans']);
    expect(keys('quarantine')).toEqual(['quarantine']);
    expect(keys('scheduled')).toEqual(['schedule']);
  });

  it('is empty until ClamAV is installed', () => {
    expect(buildSidebarGroups(null, '', 'en')).toEqual([]);
    expect(buildSidebarGroups({ ...OVERVIEW, status: { ...OVERVIEW.status, installed: false } }, '', 'en')).toEqual([]);
  });

  it('compares scans by their id', () => {
    expect(isSameSelection(null, { type: 'status' })).toBe(false);
    expect(isSameSelection({ type: 'status' }, { type: 'status' })).toBe(true);
    expect(isSameSelection({ type: 'scan', id: SCAN_ID }, { type: 'scan', id: SCAN_ID })).toBe(true);
    expect(isSameSelection({ type: 'scan', id: 'other' }, { type: 'scan', id: SCAN_ID })).toBe(false);
  });
});
