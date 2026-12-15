import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { CalculatorApi } from './calculator-api';

interface Attempt {
  readonly key: string;
  readonly id: string;
  readonly persistent: boolean;
}

@Injectable({ providedIn: 'root' })
export class OrderAttempt {
  private readonly api = inject(CalculatorApi);
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly attempts = new Map<string, string>();
  private readonly storageKey = `fbprint-angular-order-requests-v1:${this.api.url}`;

  async get(signature: string): Promise<Attempt> {
    const digest = await globalThis.crypto?.subtle?.digest(
      'SHA-256',
      new TextEncoder().encode(signature),
    );
    const persistent = digest !== undefined;
    const key = digest
      ? Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
      : signature;
    const lock = this.window?.navigator.locks;
    const lookup = () => {
      const stored = persistent ? this.read() : new Map<string, string>();
      const saved = stored.get(key) ?? this.attempts.get(key);
      if (saved) return { key, id: saved, persistent };

      const id =
        globalThis.crypto?.randomUUID?.() ??
        `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      this.attempts.set(key, id);
      if (persistent) {
        stored.set(key, id);
        this.write(stored);
      }
      return { key, id, persistent };
    };
    return persistent && lock ? lock.request(this.storageKey, lookup) : lookup();
  }

  async finish({ key, id, persistent }: Attempt): Promise<void> {
    if (this.attempts.get(key) === id) this.attempts.delete(key);
    if (!persistent) return;

    const remove = () => {
      const stored = this.read();
      if (stored.get(key) === id) {
        stored.delete(key);
        this.write(stored);
      }
    };
    const lock = this.window?.navigator.locks;
    if (lock) await lock.request(this.storageKey, remove);
    else remove();
  }

  private read(): Map<string, string> {
    try {
      const entries = JSON.parse(this.window?.localStorage.getItem(this.storageKey) ?? '[]');
      return new Map(entries);
    } catch {
      return new Map();
    }
  }

  private write(entries: Map<string, string>): void {
    try {
      this.window?.localStorage.setItem(this.storageKey, JSON.stringify([...entries].slice(-20)));
    } catch {
      // Повтор в открытой вкладке использует метку из памяти.
    }
  }
}
