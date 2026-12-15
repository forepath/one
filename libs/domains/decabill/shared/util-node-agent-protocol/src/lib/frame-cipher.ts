import { createCipheriv, createDecipheriv } from 'node:crypto';

import {
  NODE_AGENT_FRAME_CHUNK_BYTES,
  NODE_AGENT_MAX_FRAMES_PER_SESSION,
  NODE_AGENT_MAX_MESSAGE_BYTES,
} from './constants';
import type { SessionKeys } from './crypto';

/** One encrypted Socket.IO `frame` event. `f` marks the last chunk of a message. */
export interface EncryptedFrame {
  s: number;
  f: 0 | 1;
  d: string;
}

export type SessionRole = 'agent' | 'server';

const DIRECTION_AGENT_TO_SERVER = 1;
const DIRECTION_SERVER_TO_AGENT = 2;
const TAG_BYTES = 16;

/**
 * AES-256-GCM session over Socket.IO frames. Each direction has its own key; the 96-bit nonce is the direction plus a
 * 64-bit frame counter, and the counter must arrive strictly in order (replayed, dropped or reordered frames end the
 * session). Messages larger than one chunk are split and reassembled (capped at {@link NODE_AGENT_MAX_MESSAGE_BYTES}).
 */
export class FrameCipher {
  private sendSeq = 0;
  private receiveSeq = 0;
  private pending: Buffer[] = [];
  private pendingBytes = 0;
  private readonly sendKey: Buffer;
  private readonly receiveKey: Buffer;
  private readonly sendDirection: number;
  private readonly receiveDirection: number;

  constructor(
    private readonly sessionId: string,
    keys: SessionKeys,
    role: SessionRole,
  ) {
    const agent = role === 'agent';

    this.sendKey = agent ? keys.agentToServer : keys.serverToAgent;
    this.receiveKey = agent ? keys.serverToAgent : keys.agentToServer;
    this.sendDirection = agent ? DIRECTION_AGENT_TO_SERVER : DIRECTION_SERVER_TO_AGENT;
    this.receiveDirection = agent ? DIRECTION_SERVER_TO_AGENT : DIRECTION_AGENT_TO_SERVER;
  }

  /** Frames sent in this session (the agent renews the session before the counter gets large). */
  get framesSent(): number {
    return this.sendSeq;
  }

  get exhausted(): boolean {
    return this.sendSeq >= NODE_AGENT_MAX_FRAMES_PER_SESSION || this.receiveSeq >= NODE_AGENT_MAX_FRAMES_PER_SESSION;
  }

  encryptMessage(message: unknown): EncryptedFrame[] {
    const plain = Buffer.from(JSON.stringify(message), 'utf8');

    if (plain.length > NODE_AGENT_MAX_MESSAGE_BYTES) {
      throw new Error('Message too large');
    }

    const frames: EncryptedFrame[] = [];

    for (let offset = 0; offset < plain.length || offset === 0; offset += NODE_AGENT_FRAME_CHUNK_BYTES) {
      const chunk = plain.subarray(offset, offset + NODE_AGENT_FRAME_CHUNK_BYTES);
      const last = offset + NODE_AGENT_FRAME_CHUNK_BYTES >= plain.length;

      frames.push(this.encryptChunk(chunk, last));

      if (last) {
        break;
      }
    }

    return frames;
  }

  /**
   * Decrypts one frame. Returns the parsed message once its last chunk arrived, otherwise undefined.
   * Throws for every integrity problem; the caller must then drop the connection.
   */
  decryptFrame(frame: unknown): unknown {
    const value = frame as Partial<EncryptedFrame> | null;

    if (
      !value ||
      typeof value.s !== 'number' ||
      !Number.isSafeInteger(value.s) ||
      (value.f !== 0 && value.f !== 1) ||
      typeof value.d !== 'string'
    ) {
      throw new Error('Malformed frame');
    }

    if (value.s !== this.receiveSeq) {
      throw new Error('Out-of-order frame');
    }

    const data = Buffer.from(value.d, 'base64url');

    if (data.length < TAG_BYTES || data.length > NODE_AGENT_FRAME_CHUNK_BYTES + TAG_BYTES) {
      throw new Error('Malformed frame');
    }

    const decipher = createDecipheriv('aes-256-gcm', this.receiveKey, nonceFor(this.receiveDirection, value.s));

    decipher.setAAD(this.aad(this.receiveDirection, value.s, value.f));
    decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
    const plain = Buffer.concat([decipher.update(data.subarray(0, data.length - TAG_BYTES)), decipher.final()]);

    this.receiveSeq += 1;
    this.pendingBytes += plain.length;

    if (this.pendingBytes > NODE_AGENT_MAX_MESSAGE_BYTES) {
      throw new Error('Message too large');
    }

    this.pending.push(plain);

    if (value.f === 0) {
      return undefined;
    }

    const message = Buffer.concat(this.pending).toString('utf8');

    this.pending = [];
    this.pendingBytes = 0;

    return JSON.parse(message) as unknown;
  }

  private encryptChunk(chunk: Buffer, last: boolean): EncryptedFrame {
    const seq = this.sendSeq;
    const final: 0 | 1 = last ? 1 : 0;
    const cipher = createCipheriv('aes-256-gcm', this.sendKey, nonceFor(this.sendDirection, seq));

    cipher.setAAD(this.aad(this.sendDirection, seq, final));
    const data = Buffer.concat([cipher.update(chunk), cipher.final(), cipher.getAuthTag()]);

    this.sendSeq += 1;

    return { s: seq, f: final, d: data.toString('base64url') };
  }

  private aad(direction: number, seq: number, final: 0 | 1): Buffer {
    return Buffer.from(`${this.sessionId}:${direction}:${seq}:${final}`, 'utf8');
  }
}

function nonceFor(direction: number, seq: number): Buffer {
  const nonce = Buffer.alloc(12);

  nonce.writeUInt32BE(direction, 0);
  nonce.writeBigUInt64BE(BigInt(seq), 4);

  return nonce;
}
