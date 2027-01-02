import { AGENT_ENVIRONMENT_FILE_MAX_BYTES } from '../constants/agent-environment.constants';

const TAR_BLOCK_SIZE = 512;

function writeTarString(header: Buffer, value: string, offset: number, length: number): void {
  header.write(value, offset, Math.min(Buffer.byteLength(value), length), 'utf-8');
}

function writeTarOctal(header: Buffer, value: number, offset: number, length: number): void {
  writeTarString(header, `${value.toString(8).padStart(length - 1, '0')}\0`, offset, length);
}

/**
 * Builds a single-file ustar archive as expected by Docker's `PUT /containers/{id}/archive`.
 * Ownership is root (Docker ignores tar ownership unless `copyUIDGID` is requested).
 */
export function buildSingleFileTar(fileName: string, content: Buffer, mode = 0o600): Buffer {
  return buildFlatTar([{ name: fileName, content, mode }]);
}

/**
 * Builds a flat (no directories) multi-file ustar archive for Docker's `PUT /containers/{id}/archive`.
 * Ownership is root (Docker ignores tar ownership unless `copyUIDGID` is requested).
 */
export function buildFlatTar(entries: ReadonlyArray<{ name: string; content: Buffer; mode?: number }>): Buffer {
  const parts: Buffer[] = [];
  const mtime = Math.floor(Date.now() / 1000);

  for (const { name, content, mode = 0o600 } of entries) {
    if (!name || name.includes('/') || name === '.' || name === '..' || Buffer.byteLength(name) > 100) {
      throw new Error(`Invalid tar entry name '${name}'`);
    }

    const header = Buffer.alloc(TAR_BLOCK_SIZE, 0);

    writeTarString(header, name, 0, 100);
    writeTarOctal(header, mode, 100, 8);
    writeTarOctal(header, 0, 108, 8);
    writeTarOctal(header, 0, 116, 8);
    writeTarOctal(header, content.length, 124, 12);
    writeTarOctal(header, mtime, 136, 12);
    header.fill(' ', 148, 156);
    header.write('0', 156, 1, 'ascii');
    writeTarString(header, 'ustar\0', 257, 6);
    writeTarString(header, '00', 263, 2);
    writeTarString(header, 'root', 265, 32);
    writeTarString(header, 'root', 297, 32);

    let checksum = 0;

    for (const byte of header) {
      checksum += byte;
    }

    writeTarString(header, `${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8);

    const padding = (TAR_BLOCK_SIZE - (content.length % TAR_BLOCK_SIZE)) % TAR_BLOCK_SIZE;

    parts.push(header, content, Buffer.alloc(padding, 0));
  }

  return Buffer.concat([...parts, Buffer.alloc(TAR_BLOCK_SIZE * 2, 0)]);
}

function readTarOctal(block: Buffer, offset: number, length: number): number {
  const field = block.subarray(offset, offset + length).toString('ascii');
  const nul = field.indexOf('\0');
  const raw = (nul >= 0 ? field.slice(0, nul) : field).trim();

  if (!raw) {
    return 0;
  }

  if (!/^[0-7]+$/.test(raw)) {
    throw new Error('Unsupported tar header encoding');
  }

  return parseInt(raw, 8);
}

/**
 * Returns the content of the first regular file in a tar archive (as returned by Docker's
 * `GET /containers/{id}/archive` for a file path). PAX / GNU long-name meta entries are skipped.
 * @throws Error when the archive is malformed, has no regular file or the file exceeds `maxBytes`.
 */
export function extractFirstFileFromTar(archive: Buffer, maxBytes = AGENT_ENVIRONMENT_FILE_MAX_BYTES): Buffer {
  let offset = 0;

  while (offset + TAR_BLOCK_SIZE <= archive.length) {
    const header = archive.subarray(offset, offset + TAR_BLOCK_SIZE);

    if (header.every((byte) => byte === 0)) {
      break;
    }

    const size = readTarOctal(header, 124, 12);
    const type = String.fromCharCode(header[156] || 0x30);
    const dataStart = offset + TAR_BLOCK_SIZE;
    const dataEnd = dataStart + size;

    if (dataEnd > archive.length) {
      throw new Error('Truncated tar archive');
    }

    if (type === '0' || type === '7') {
      if (size > maxBytes) {
        throw new Error(`Archived file exceeds ${maxBytes} bytes`);
      }

      return Buffer.from(archive.subarray(dataStart, dataEnd));
    }

    offset = dataStart + Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
  }

  throw new Error('Tar archive does not contain a regular file');
}
