import { saveTextFile } from '@forepath/shared/frontend/util-download';
import QRCode from 'qrcode';

import {
  WIREGUARD_PRESHARED_KEY_PLACEHOLDER,
  WIREGUARD_PRIVATE_KEY_PLACEHOLDER,
} from '../constants/wireguard.constants';
import type { InterconnectExternalConfig } from '../types/interconnect.types';

import { validateWireguardKey } from './wireguard-keys.utils';

/** One config value on one line: server values never break out of their line. */
export function line(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * wg-quick configuration of an external device. Without `privateKey` (or a `presharedKey` for links with one) the
 * matching lines carry placeholders: a template the user completes on the device.
 */
export function buildWireguardConfig(
  config: InterconnectExternalConfig,
  privateKey?: string | null,
  presharedKey?: string | null,
): string {
  const lines = [
    '[Interface]',
    `PrivateKey = ${privateKey && validateWireguardKey(privateKey) ? privateKey.trim() : WIREGUARD_PRIVATE_KEY_PLACEHOLDER}`,
    `Address = ${line(config.addresses.join(', '))}`,
    `MTU = ${Number.isFinite(config.mtu) ? Math.trunc(config.mtu) : 1420}`,
  ];

  for (const peer of config.peers) {
    lines.push('', '[Peer]', `PublicKey = ${line(peer.publicKey)}`);

    if (peer.pskEnabled) {
      lines.push(
        `PresharedKey = ${presharedKey && validateWireguardKey(presharedKey) ? presharedKey.trim() : WIREGUARD_PRESHARED_KEY_PLACEHOLDER}`,
      );
    }

    if (peer.endpoint) lines.push(`Endpoint = ${line(peer.endpoint)}`);

    lines.push(`AllowedIPs = ${line(peer.allowedIps.join(', '))}`);

    if (peer.keepalive > 0) lines.push(`PersistentKeepalive = ${Math.trunc(peer.keepalive)}`);
  }

  return `${lines.join('\n')}\n`;
}

/** File name of a device configuration (`<name>.conf`, wg-quick interface names allow [a-zA-Z0-9_=+.-], 15 chars). */
export function wireguardConfigFileName(name: string): string {
  const base = name
    .trim()
    .replace(/[^a-zA-Z0-9_=+.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 15);

  return `${base || 'decabill'}.conf`;
}

/** Saves the configuration as a file (local blob, nothing is uploaded). */
export function downloadWireguardConfig(text: string, fileName: string): void {
  saveTextFile(text, fileName);
}

/** QR code of the configuration (WireGuard mobile apps scan it), as a data URL. */
export async function wireguardConfigQr(text: string): Promise<string> {
  return await QRCode.toDataURL(text, { margin: 1, width: 280, errorCorrectionLevel: 'M' });
}
