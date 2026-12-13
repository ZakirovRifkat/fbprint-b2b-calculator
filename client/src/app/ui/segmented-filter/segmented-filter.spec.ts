import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  SegmentedFilter,
  SegmentedFilterChange,
  SegmentedFilterMode,
  SegmentedFilterOption,
  SegmentedFilterSize,
} from './segmented-filter';

const OPTIONS: SegmentedFilterOption[] = [
  { value: 'all', label: 'Все', count: 5 },
  { value: 'work', label: 'В работе', count: 0 },
  { value: 'done', label: 'Отгружены' },
];

@Component({
  imports: [SegmentedFilter],
  template: `
    <fb-segmented-filter
      [label]="label()"
      [mode]="mode()"
      [size]="size()"
      [options]="options()"
      [phoneColumns]="phoneColumns()"
      [(value)]="value"
      [(selected)]="selected"
      (changed)="changes.push($event)"
    />
  `,
})
class Host {
  readonly label = signal('Показать');
  readonly mode = signal<SegmentedFilterMode>('single');
  readonly size = signal<SegmentedFilterSize>('md');
  readonly options = signal(OPTIONS);
  readonly phoneColumns = signal<unknown>(undefined);
  readonly value = signal<string | null>('all');
  readonly selected = signal<readonly string[]>([]);
  readonly changes: SegmentedFilterChange[] = [];
}

interface Item {
  readonly id: number;
}

@Component({
  imports: [SegmentedFilter],
  template: `
    <fb-segmented-filter
      [options]="options"
      [value]="value"
      [compareWith]="byId"
      (changed)="changes.push($event)"
    />
  `,
})
class CompareHost {
  readonly options: SegmentedFilterOption<Item>[] = [
    { value: { id: 1 }, label: 'Пункт 1' },
    { value: { id: 2 }, label: 'Пункт 2' },
  ];
  readonly value: Item = { id: 2 };
  readonly byId = (a: Item, b: Item) => a.id === b.id;
  readonly changes: SegmentedFilterChange<Item>[] = [];
}

describe('SegmentedFilter', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const filter = el.querySelector('fb-segmented-filter') as HTMLElement;
    const buttons = () => Array.from(filter.querySelectorAll('button'));
    return { fixture, host: fixture.componentInstance, filter, buttons };
  }

  it('группа с подписью, кнопки type=button с aria-pressed и числом', () => {
    const { filter, buttons } = setup();
    expect(filter.getAttribute('role')).toBe('group');
    expect(filter.getAttribute('aria-label')).toBe('Показать');
    expect(filter.className).toBe(
      'fb-segmented-filter fb-segmented-filter--md fb-segmented-filter--single',
    );
    const [all, work, done] = buttons();
    expect(all.type).toBe('button');
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(work.getAttribute('aria-pressed')).toBe('false');
    expect(work.querySelector('.fb-segmented-filter__count')?.textContent).toBe('0');
    expect(done.querySelector('.fb-segmented-filter__count')).toBeNull();
  });

  it('без подписи — ряд без роли', async () => {
    const { fixture, host, filter } = setup();
    host.label.set('');
    await fixture.whenStable();
    expect(filter.hasAttribute('role')).toBe(false);
    expect(filter.hasAttribute('aria-label')).toBe(false);
  });

  it('single: нажатие выбирает, повторное ничего не меняет (SEG-03)', async () => {
    const { fixture, host, buttons } = setup();
    buttons()[1].click();
    await fixture.whenStable();
    expect(host.value()).toBe('work');
    expect(buttons()[1].getAttribute('aria-pressed')).toBe('true');
    expect(buttons()[0].getAttribute('aria-pressed')).toBe('false');
    buttons()[1].click();
    await fixture.whenStable();
    expect(host.changes).toEqual([{ value: 'work', pressed: true }]);
  });

  it('кнопки не пересоздаются при нажатии (SEG-10)', async () => {
    const { fixture, buttons } = setup();
    const before = buttons();
    before[2].click();
    await fixture.whenStable();
    expect(buttons()).toEqual(before);
  });

  it('toggle: каждая кнопка включается и выключается сама', async () => {
    const { fixture, host, filter, buttons } = setup();
    host.mode.set('toggle');
    await fixture.whenStable();
    expect(filter.classList).toContain('fb-segmented-filter--toggle');
    expect(buttons().every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    buttons()[0].click();
    buttons()[2].click();
    await fixture.whenStable();
    expect(host.selected()).toEqual(['all', 'done']);
    buttons()[0].click();
    await fixture.whenStable();
    expect(host.selected()).toEqual(['done']);
    expect(host.changes).toEqual([
      { value: 'all', pressed: true },
      { value: 'done', pressed: true },
      { value: 'all', pressed: false },
    ]);
  });

  it('колонки на телефоне: по размеру, не больше числа кнопок', async () => {
    const { fixture, host, filter } = setup();
    const columns = () => filter.style.getPropertyValue('--fb-segmented-filter-columns');
    expect(columns()).toBe('3');
    host.size.set('sm');
    await fixture.whenStable();
    expect(columns()).toBe('2');
    host.options.set([OPTIONS[0]]);
    await fixture.whenStable();
    expect(columns()).toBe('1');
    host.options.set(OPTIONS);
    host.phoneColumns.set(1);
    await fixture.whenStable();
    expect(columns()).toBe('1');
  });
  it('phoneColumns не число — запасное значение по размеру, не NaN', async () => {
    const { fixture, host, filter } = setup();
    const columns = () => filter.style.getPropertyValue('--fb-segmented-filter-columns');
    for (const bad of ['abc', '', 0, -2, null, Number.NaN]) {
      host.phoneColumns.set(bad);
      await fixture.whenStable();
      expect(columns()).toBe('3');
    }
    host.phoneColumns.set('2');
    await fixture.whenStable();
    expect(columns()).toBe('2');
  });

  it('compareWith: значения-объекты сравниваются своим способом', async () => {
    const fixture = TestBed.createComponent(CompareHost);
    fixture.detectChanges();
    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    buttons[1].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.changes).toEqual([]);
  });
});
