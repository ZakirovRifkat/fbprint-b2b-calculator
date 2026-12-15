import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Button } from '../../ui/button/button';
import { FbToast } from '../../ui/toast/toast';
import { CalculatorCatalog } from './calculator-catalog';
import { articleKey } from './calculator-data';
import { CalculatorDraft } from './calculator-draft';

@Component({
  selector: 'fb-calculator-excel-export',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      fbButton
      variant="secondary"
      type="button"
      [loading]="busy()"
      [disabled]="!draft.lines().length"
      (click)="download()"
    >
      Скачать Excel
    </button>
  `,
})
export class CalculatorExcelExport {
  protected readonly draft = inject(CalculatorDraft);
  protected readonly busy = signal(false);
  private readonly toast = inject(FbToast);
  private readonly session = inject(CalculatorCatalog);

  protected async download(): Promise<void> {
    const lines = this.draft.lines();
    if (!lines.length || this.busy()) return;

    const catalog = this.session.catalog();
    const categories = new Map(catalog.categories.map(({ id, size }) => [id, size]));
    const sizes = new Map(
      catalog.articles.map((article) => [articleKey(article), categories.get(article.categoryId)]),
    );
    this.busy.set(true);
    try {
      const { buildOrderWorkbook, draftWorkbookName, saveWorkbook } =
        await import('../../../../../js/excel-workbook.js');
      const workbook = await buildOrderWorkbook(
        lines.map((line) => ({ ...line, size: sizes.get(line.key) })),
      );
      if (catalog !== this.session.catalog()) return;
      await saveWorkbook(workbook, draftWorkbookName());
      this.toast.show('Файл Excel скачан.');
    } catch {
      this.toast.show('Не удалось подготовить файл Excel. Попробуйте ещё раз.', { persist: true });
    } finally {
      this.busy.set(false);
    }
  }
}
