import { BadRequestException } from '@nestjs/common';

import {
  ancestorLayerPaths,
  assertLayerPathAllowedForScope,
  childSegmentUnder,
  inferLayerEntryKind,
  isLayerPathAllowedForScope,
  joinLayerChildPath,
  joinPathParameter,
  parentLayerPath,
  sanitizeLayerRelativePath,
  sha256Hex,
  toEmittedLayerPath,
} from './opencode-layer-file-path.utils';

describe('opencode-layer-file-path.utils', () => {
  it('sanitizes paths as-is and rejects traversal', () => {
    expect(sanitizeLayerRelativePath('./a/b.md')).toBe('a/b.md');
    expect(sanitizeLayerRelativePath('/tmp/skills/foo')).toBe('/tmp/skills/foo');
    expect(sanitizeLayerRelativePath('skills/foo.md')).toBe('skills/foo.md');
    expect(() => sanitizeLayerRelativePath('../secret')).toThrow(BadRequestException);
    expect(() => sanitizeLayerRelativePath('C:\\windows')).toThrow(BadRequestException);
    expect(() => sanitizeLayerRelativePath('/opt/skills/**')).toThrow(BadRequestException);
    expect(() => sanitizeLayerRelativePath('skills/*')).toThrow(BadRequestException);
  });

  it('emits the sanitized path without managed prefixes', () => {
    expect(toEmittedLayerPath('global', 'skills/foo.md')).toBe('skills/foo.md');
    expect(toEmittedLayerPath('workspace', '/tmp/skills/x.md')).toBe('/tmp/skills/x.md');
    expect(toEmittedLayerPath('global', '.agenstra/layer/global/a.md')).toBe('.agenstra/layer/global/a.md');
  });

  it('computes parents, ancestors, and child segments', () => {
    expect(parentLayerPath('skills/foo/bar.md')).toBe('skills/foo');
    expect(parentLayerPath('/tmp/a')).toBe('/tmp');
    expect(parentLayerPath('foo.md')).toBe(null);
    expect(ancestorLayerPaths('skills/foo/bar.md')).toEqual(['skills', 'skills/foo']);
    expect(ancestorLayerPaths('/tmp/skills/x')).toEqual(['/tmp', '/tmp/skills']);
    expect(inferLayerEntryKind('skills/foo')).toBe('directory');
    expect(inferLayerEntryKind('skills/foo/SKILL.md')).toBe('file');
    expect(childSegmentUnder('skills', 'skills/foo/bar.md')).toBe('foo');
    expect(childSegmentUnder('.', 'skills/foo.md')).toBe('skills');
    expect(childSegmentUnder('.', '/opt/skills/test')).toBe('opt');
    expect(childSegmentUnder('/opt/skills/test', '/opt/skills/test/a.md')).toBe('a.md');
    expect(joinLayerChildPath('/opt/skills', 'abc')).toBe('/opt/skills/abc');
    expect(joinLayerChildPath('/', 'opt')).toBe('/opt');
    expect(joinLayerChildPath('.', 'skills')).toBe('skills');
  });

  it('joins the parts of a route', () => {
    expect(joinPathParameter(['skills', 'a.md'])).toBe('skills/a.md');
    expect(joinPathParameter('a.md')).toBe('a.md');
  });

  it('hashes content', () => {
    expect(sha256Hex('hi')).toHaveLength(64);
  });

  describe('workspace layer path allowlist', () => {
    it('allows relative paths and the allowed absolute roots for workspace scope', () => {
      expect(assertLayerPathAllowedForScope('workspace', 'skills/foo/SKILL.md')).toBe('skills/foo/SKILL.md');
      expect(assertLayerPathAllowedForScope('workspace', '/app/.opencode/agent.md')).toBe('/app/.opencode/agent.md');
      expect(assertLayerPathAllowedForScope('workspace', '/home/agenstra/.config/opencode/skills/x.md')).toBe(
        '/home/agenstra/.config/opencode/skills/x.md',
      );
      expect(assertLayerPathAllowedForScope('workspace', '/opt/skills/test/SKILL.md')).toBe(
        '/opt/skills/test/SKILL.md',
      );
    });

    it('rejects other absolute paths for workspace scope', () => {
      for (const path of [
        '/home/agenstra/.ssh/authorized_keys',
        '/home/agenstra/.bashrc',
        '/opt/agenstra/mcp/agenstra-context-mcp.cjs',
        '/opt/skills-evil/x.md',
        '/tmp/x',
      ]) {
        expect(() => assertLayerPathAllowedForScope('workspace', path)).toThrow(BadRequestException);
      }
    });

    it('keeps arbitrary absolute paths for the admin-only global scope', () => {
      expect(assertLayerPathAllowedForScope('global', '/opt/agenstra/custom/x.md')).toBe('/opt/agenstra/custom/x.md');
    });

    it('admits ancestor directories of allowed roots only when requested', () => {
      expect(isLayerPathAllowedForScope('workspace', '/home/agenstra')).toBe(false);
      expect(isLayerPathAllowedForScope('workspace', '/home/agenstra', { allowRootAncestors: true })).toBe(true);
      expect(isLayerPathAllowedForScope('workspace', '/home/other', { allowRootAncestors: true })).toBe(false);
    });
  });
});
