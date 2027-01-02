import { Injectable } from '@nestjs/common';

const CHECK_URL = 'https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number';
const PROBE_TIMEOUT_MS = 5_000;
const CHECK_TIMEOUT_MS = 8_000;

/** The service of the European Commission that knows the VAT ids of all member states. */
@Injectable()
export class ViesClient {
  /** Fails when there is no answer. Any answer, also a refusal, means that the service can be reached. */
  async isReachable(): Promise<boolean> {
    return await this.send(
      { countryCode: 'DE', vatNumber: '000000000' },
      PROBE_TIMEOUT_MS,
      async ({ status }) => status > 0,
    );
  }

  async isValid(countryCode: string, vatNumber: string): Promise<boolean> {
    return await this.send({ countryCode, vatNumber }, CHECK_TIMEOUT_MS, async (response) => {
      if (!response.ok && response.status >= 500) throw new Error(`VIES HTTP ${response.status}`);

      const { valid } = (await response.json()) as { valid?: boolean };

      return Boolean(valid);
    });
  }

  /** The time limit also covers reading the answer. */
  private async send<T>(
    request: { countryCode: string; vatNumber: string },
    timeoutMs: number,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await read(
        await fetch(CHECK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(request),
          signal: controller.signal,
        }),
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
