import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { curlBundleDownload, installAgentUpdate, type BundleDownload } from './agent-update';

function downloading(body: string | Error): jest.Mock<ReturnType<BundleDownload>, Parameters<BundleDownload>> {
  return jest.fn(async (_url: string, _tenant: string, destination: string) => {
    if (body instanceof Error) throw body;

    await writeFile(destination, body);
  });
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('installAgentUpdate', () => {
  it('downloads from the enrolled API, verifies the checksum and replaces the bundle', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agent-update-'));
    const download = downloading('console.log("v2")');

    await writeFile(join(dir, 'agent.cjs'), 'old');
    await installAgentUpdate({
      apiBaseUrl: 'https://billing.example.com/api',
      tenantId: 'default',
      expectedSha256: sha256('console.log("v2")'),
      installDir: dir,
      download,
    });

    expect(download).toHaveBeenCalledWith(
      'https://billing.example.com/api/public/node-agent/bundle',
      'default',
      join(dir, 'agent.cjs.update'),
    );
    expect(await readFile(join(dir, 'agent.cjs'), 'utf8')).toBe('console.log("v2")');
  });

  it('keeps the current bundle and removes the download on a checksum mismatch or a failed download', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agent-update-'));
    const params = { apiBaseUrl: 'https://b.example/api', tenantId: 't', installDir: dir };

    await writeFile(join(dir, 'agent.cjs'), 'old');
    await expect(
      installAgentUpdate({ ...params, expectedSha256: 'a'.repeat(64), download: downloading('evil') }),
    ).rejects.toThrow('checksum');
    await expect(access(join(dir, 'agent.cjs.update'))).rejects.toThrow();
    await expect(
      installAgentUpdate({
        ...params,
        expectedSha256: 'a'.repeat(64),
        download: downloading(new Error('Bundle download failed (curl exit 22)')),
      }),
    ).rejects.toThrow('curl exit 22');
    await expect(
      installAgentUpdate({ ...params, expectedSha256: sha256(''), download: downloading('') }),
    ).rejects.toThrow('invalid size');
    await expect(
      installAgentUpdate({ ...params, expectedSha256: 'not-a-hash', download: downloading('x') }),
    ).rejects.toThrow('Invalid bundle checksum');
    expect(await readFile(join(dir, 'agent.cjs'), 'utf8')).toBe('old');
  });
});

const hasCurl = (() => {
  try {
    execFileSync('curl', ['--version'], { stdio: 'ignore' });

    return true;
  } catch {
    return false;
  }
})();

(hasCurl ? describe : describe.skip)('curlBundleDownload (curl)', () => {
  async function withServer(run: (base: string, seen: string[]) => Promise<void>) {
    const seen: string[] = [];
    const server = createServer((req, res) => {
      seen.push(`${req.url} ${req.headers['x-tenant']}`);

      if (req.url === '/redirect') {
        res.writeHead(302, { location: '/bundle' }).end();
      } else if (req.url === '/bundle') {
        res.end('bundle-bytes');
      } else {
        res.writeHead(500).end();
      }
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      await run(`http://127.0.0.1:${(server.address() as { port: number }).port}`, seen);
    } finally {
      server.close();
    }
  }

  it('downloads into the file with the tenant header and fails on HTTP errors', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agent-curl-'));

    await withServer(async (base, seen) => {
      await curlBundleDownload(`${base}/bundle`, 'default', join(dir, 'a'));

      expect(await readFile(join(dir, 'a'), 'utf8')).toBe('bundle-bytes');
      expect(seen).toContain('/bundle default');
      await expect(curlBundleDownload(`${base}/fail`, 'default', join(dir, 'b'))).rejects.toThrow('curl exit 22');
    });
  });

  it('does not follow redirects and refuses invalid tenants', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agent-curl-'));

    await withServer(async (base, seen) => {
      await curlBundleDownload(`${base}/redirect`, 'default', join(dir, 'r')).catch(() => undefined);

      expect(seen).not.toContain('/bundle default');
    });
    await expect(curlBundleDownload('https://b.example/x', 'bad\r\nx-evil: 1', join(dir, 'x'))).rejects.toThrow(
      'Invalid tenant',
    );
  });
});
