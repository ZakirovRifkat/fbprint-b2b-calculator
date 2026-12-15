import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalculatorApi } from './calculator-api';
import { OrderAttempt } from './order-attempt';

const config = window as Window & { FBPRINT_CONFIG?: { apiUrl: string } };

describe('Отправка заявки в Apps Script', () => {
  beforeEach(() => {
    config.FBPRINT_CONFIG = { apiUrl: 'https://orders.invalid/exec' };
  });

  afterEach(() => {
    delete config.FBPRINT_CONFIG;
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('отправляет простой POST и передаёт номер заявки из ответа', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true, number: 'FB-0042' }));
    vi.stubGlobal('fetch', fetch);

    const api = TestBed.inject(CalculatorApi);
    const payload = { password: 'stub', lines: [], requestId: 'attempt' };
    expect(await api.request('order', payload)).toEqual({ ok: true, number: 'FB-0042' });
    expect(fetch).toHaveBeenCalledWith(api.url, {
      method: 'POST',
      body: JSON.stringify({ ...payload, action: 'order' }),
      redirect: 'follow',
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    });
  });

  it('передаёт отказ Apps Script даже при успешном HTTP-ответе', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ error: { message: 'Попробуйте через минуту' } })),
    );
    await expect(TestBed.inject(CalculatorApi).request('order', {})).rejects.toThrow(
      'Попробуйте через минуту',
    );
  });

  it('хранит метку до подтверждения и повторно использует после перезагрузки', async () => {
    const attempts = TestBed.inject(OrderAttempt);
    vi.stubGlobal('crypto', {
      randomUUID: () => globalThis.Math.random().toString(36),
      subtle: { digest: async (_algorithm: string, data: Uint8Array) => data.buffer },
    });
    const attempt = await attempts.get('rows-A');
    const another = await attempts.get('rows-B');
    expect(another.id).not.toBe(attempt.id);

    TestBed.resetTestingModule();
    const reloaded = TestBed.inject(OrderAttempt);
    expect(await reloaded.get('rows-A')).toEqual(attempt);
    await reloaded.finish(attempt);
    expect((await reloaded.get('rows-A')).id).not.toBe(attempt.id);
    expect(await reloaded.get('rows-B')).toEqual(another);
  });
});
