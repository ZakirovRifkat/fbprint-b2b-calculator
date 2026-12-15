import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, linkedSignal } from '@angular/core';
import { CalculatorApi } from './calculator-api';
import { CalculatorCatalog } from './calculator-catalog';
import { Urgency, roundMoney } from './calculator-data';
import { DRAFT_STORAGE_KEY, readDraftSnapshot } from './calculator-draft-storage';

export interface DraftLine {
  readonly key: string;
  readonly sku: string;
  readonly name: string;
  readonly company: string;
  readonly quantity: number;
  readonly urgency: Urgency;
  readonly unitPrice: number;
  readonly total: number;
}

/** Черновик калькулятора, изолированный по подключению и заказчику. */
@Injectable({ providedIn: 'root' })
export class CalculatorDraft {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly api = inject(CalculatorApi);
  private readonly catalog = inject(CalculatorCatalog);
  private storage: Storage | null = null;
  private readonly storageKey = computed(() => {
    if (!this.api.url) return DRAFT_STORAGE_KEY;
    const scope = this.catalog.draftScope();
    return scope ? `${DRAFT_STORAGE_KEY.replace('-demo', '-live')}:${this.api.url}:${scope}` : null;
  });
  private readonly draft = linkedSignal({
    source: () => [this.storageKey(), this.catalog.password()] as const,
    computation: (): readonly DraftLine[] => this.readStored() ?? [],
  });
  readonly lines = this.draft.asReadonly();
  readonly total = computed(() =>
    roundMoney(this.lines().reduce((amount, line) => amount + line.total, 0)),
  );

  constructor() {
    try {
      this.storage = this.window?.localStorage ?? null;
    } catch {
      this.storage = null;
    }
    this.window?.addEventListener('storage', this.onStorage);
    inject(DestroyRef).onDestroy(() => this.window?.removeEventListener('storage', this.onStorage));
  }

  add(line: DraftLine): void {
    this.updateLines((lines) =>
      lines.some((entry) => entry.key === line.key) ? lines : [...lines, line],
    );
  }

  update(line: DraftLine): void {
    this.updateLines((lines) =>
      lines.some((entry) => entry.key === line.key)
        ? lines.map((entry) => (entry.key === line.key ? line : entry))
        : lines,
    );
  }

  remove(key: string): void {
    this.updateLines((lines) => lines.filter((line) => line.key !== key));
  }

  clear(): void {
    this.updateLines(() => []);
  }

  matches(snapshot: readonly DraftLine[]): boolean {
    const lines = this.readStored() ?? this.lines();
    return (
      lines.length === snapshot.length &&
      snapshot.every((line, index) => sameLine(line, lines[index]))
    );
  }

  removeSent(snapshot: readonly DraftLine[]): void {
    const sent = new Map(snapshot.map((line) => [line.key, line]));
    this.updateLines((lines) => lines.filter((line) => !sameLine(line, sent.get(line.key))));
  }

  restore(entries: readonly DraftLine[], position = Number.POSITIVE_INFINITY): number {
    let count = 0;
    this.updateLines((lines) => {
      const existing = new Set(lines.map((line) => line.key));
      const restored = entries.filter((line) => {
        if (existing.has(line.key)) return false;
        existing.add(line.key);
        return true;
      });
      count = restored.length;
      if (!count) return lines;
      return [...lines.slice(0, position), ...restored, ...lines.slice(position)];
    });
    return count;
  }

  private updateLines(update: (lines: readonly DraftLine[]) => readonly DraftLine[]): void {
    const current = this.readStored() ?? this.draft();
    const next = update(current);
    this.draft.set(next);
    const key = this.storageKey();
    if (next !== current && this.storage && key) {
      try {
        this.storage.setItem(key, JSON.stringify(next));
      } catch {
        this.storage = null;
      }
    }
  }

  private readStored(): readonly DraftLine[] | null {
    const key = this.storageKey();
    if (!this.storage || !key) return null;
    try {
      return readDraftSnapshot(this.storage.getItem(key));
    } catch {
      this.storage = null;
      return null;
    }
  }

  private readonly onStorage = (event: StorageEvent): void => {
    if (!this.storage || event.storageArea !== this.storage) return;
    if (event.key !== this.storageKey() && event.key !== null) return;
    // Читаем последний снимок: к моменту доставки события другая вкладка могла обновить его.
    const saved = this.readStored();
    if (saved) this.draft.set(saved);
  };
}

function sameLine(a: DraftLine, b: DraftLine | undefined): boolean {
  return (
    !!b &&
    a.key === b.key &&
    a.sku === b.sku &&
    a.name === b.name &&
    a.company === b.company &&
    a.quantity === b.quantity &&
    a.urgency === b.urgency &&
    a.unitPrice === b.unitPrice &&
    a.total === b.total
  );
}
