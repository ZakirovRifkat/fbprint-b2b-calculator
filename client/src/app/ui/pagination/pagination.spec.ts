import { PaginationItem, paginationItems } from './pagination';

describe('paginationItems', () => {
  const cases: [number, number, PaginationItem[]][] = [
    [1, 0, []],
    [1, 1, [1]],
    [1, 3, [1, 2, 3]],
    [1, 5, [1, 2, 'gap-5', 5]],
    [3, 5, [1, 2, 3, 4, 5]],
    [5, 10, [1, 'gap-4', 4, 5, 6, 'gap-10', 10]],
    [10, 10, [1, 'gap-9', 9, 10]],
  ];

  it.each(cases)('выбирает номера для страницы %d из %d', (current, count, expected) => {
    expect(paginationItems(current, count)).toEqual(expected);
  });
});
