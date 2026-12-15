import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

interface ApiConfig {
  readonly apiUrl?: string;
  readonly requestTimeoutMs?: number;
}

@Injectable({ providedIn: 'root' })
export class CalculatorApi {
  private readonly config = (
    inject(DOCUMENT).defaultView as (Window & { FBPRINT_CONFIG?: ApiConfig }) | null
  )?.FBPRINT_CONFIG;

  readonly url = this.config?.apiUrl?.trim() ?? '';

  async request(
    action: string,
    fields: object,
    timeoutMs = this.config?.requestTimeoutMs || 20000,
  ): Promise<unknown> {
    if (!this.url) throw new Error('Адрес сервера не настроен.');
    let response: Response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        body: JSON.stringify({ ...fields, action }),
        redirect: 'follow',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      throw new Error(timedOut ? 'Сервер не ответил вовремя.' : 'Нет связи с сервером.', {
        cause: error,
      });
    }
    if (!response.ok) throw new Error(`Сервер ответил с кодом ${response.status}.`);
    const result = await response.json().catch(() => null);
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Сервер вернул неожиданный ответ.');
    }
    if (result.error || result.ok === false) {
      const message = result.error?.message;
      throw new Error(typeof message === 'string' ? message : 'Сервер отклонил запрос.');
    }
    return result;
  }
}
