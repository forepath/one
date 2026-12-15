import {
  DEFAULT_SCRIPT_WORK_DIR,
  normalizeScriptWorkDir,
  quoteShellLiteral,
  validateScriptWorkDir,
} from './work-dir.utils';

describe('workDirUtils', () => {
  it('normalizes empty workDir to default', () => {
    expect(normalizeScriptWorkDir(undefined)).toBe(DEFAULT_SCRIPT_WORK_DIR);
    expect(normalizeScriptWorkDir('  ')).toBe(DEFAULT_SCRIPT_WORK_DIR);
  });

  it('accepts valid paths under /opt', () => {
    expect(validateScriptWorkDir('/opt/custom-app')).toBe('/opt/custom-app');
    expect(validateScriptWorkDir('/opt/my_app/sub-dir')).toBe('/opt/my_app/sub-dir');
  });

  it('rejects paths outside the allowlist', () => {
    expect(() => validateScriptWorkDir('/tmp/evil')).toThrow();
    expect(() => validateScriptWorkDir('/opt/bad;rm')).toThrow();
    expect(() => validateScriptWorkDir('relative/path')).toThrow();
  });

  it('quotes shell literals safely', () => {
    expect(quoteShellLiteral('/opt/custom-app')).toBe("'/opt/custom-app'");
    expect(quoteShellLiteral("'/opt/evil'")).toBe(`''"'"'/opt/evil'"'"''`);
  });
});
