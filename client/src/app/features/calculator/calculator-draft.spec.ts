import { TestBed } from '@angular/core/testing';
import { CalculatorDraft, DraftLine } from './calculator-draft';
import { DRAFT_STORAGE_KEY } from './calculator-draft-storage';

const line: DraftLine = {
  key: 'demo_a/1001',
  sku: '1001',
  name: 'Этикетка',
  company: 'Демо-компания А',
  quantity: 4000,
  urgency: 'standard',
  unitPrice: 1,
  total: 4000,
};

describe('CalculatorDraft', () => {
  beforeEach(() => localStorage.removeItem(DRAFT_STORAGE_KEY));
  afterEach(() => localStorage.removeItem(DRAFT_STORAGE_KEY));

  it('сохраняет добавление и изменение тиража и восстанавливает черновик', () => {
    const draft = TestBed.inject(CalculatorDraft);
    draft.add(line);
    draft.update({ ...line, quantity: 8000, total: 8000 });
    TestBed.resetTestingModule();

    const restored = TestBed.inject(CalculatorDraft);
    expect(restored.lines()).toEqual([{ ...line, quantity: 8000, total: 8000 }]);
    expect(restored.total()).toBe(8000);
  });

  it('обновляет черновик по событиям другой вкладки и не записывает снимок обратно', () => {
    const draft = TestBed.inject(CalculatorDraft);
    const notify = (key: string | null) =>
      window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }));
    const raw = JSON.stringify([line, { ...line, quantity: 0 }]);
    localStorage.setItem(DRAFT_STORAGE_KEY, raw);
    notify(DRAFT_STORAGE_KEY);
    expect(draft.lines()).toEqual([line]);
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBe(raw);

    localStorage.removeItem(DRAFT_STORAGE_KEY);
    notify(null);
    expect(draft.lines()).toEqual([]);
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });
});
