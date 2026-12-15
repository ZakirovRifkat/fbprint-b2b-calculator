import { parseImportRows } from '../../../../../../js/excel-import-parser.js';
import { demoCatalog } from '../calculator-data';
import { buildReview, ReviewItem } from './import-review';

describe('Проверка Excel', () => {
  it('разбирает заголовки и отличает данные файла от компании, угаданной по артикулу', () => {
    const rows = parseImportRows(
      [
        ['Артикул', 'Тираж', 'Срок'],
        ['1001', '3 000,0', 'Срочный'],
        ['2001', 4000],
        ['1001', 4000],
        ['9999', 4000],
      ],
      '',
      null,
      demoCatalog.companies,
    ).map((row, id) => ({ ...row, id }));

    const review = buildReview(rows, 'demo_a', []);
    expect(review.map(({ status }) => status)).toEqual(['reduced', 'good', 'duplicate', 'missing']);
    expect(review[0].draftLine).toMatchObject({ quantity: 3000, urgency: 'standard', total: 4200 });
    expect(review[0].urgencyDropped).toBe(true);
    expect(review[1].companyInferred).toBe(true);
    expect(review[1].draftLine?.key).toBe('demo_b/2001');
    expect(review[2].message).toContain('строка 2');
  });

  it('не дублирует черновик и пересчитывает повторы после удаления первой строки', () => {
    const item: ReviewItem = {
      id: 0,
      companyId: 'demo_a',
      sku: '1001',
      quantity: 4000,
      urgency: 'standard',
      source: 'строка 2',
    };
    const other = { ...item, id: 1, source: 'строка 3' };
    const [first, duplicate] = buildReview([item, other], 'demo_b', []);
    expect(first.status).toBe('good');
    expect(duplicate.status).toBe('duplicate');
    expect(buildReview([other], 'demo_b', [])[0].status).toBe('good');
    expect(buildReview([other], 'demo_b', [first.draftLine!])[0].status).toBe('inOrder');
  });
});
