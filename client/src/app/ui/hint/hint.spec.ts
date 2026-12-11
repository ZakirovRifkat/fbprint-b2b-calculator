import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HINT_HIDE_DELAY, HINT_SHOW_DELAY, Hint, hintPositions } from './hint';

@Component({
  imports: [Hint],
  template: `
    <button type="button" aria-describedby="error-1" [fbHint]="text()">
      Кнопка
      <input aria-label="Вложенное поле" />
    </button>
  `,
})
class Host {
  readonly text = signal('Удалить пункт');
}

/** Событие указателя с нужным типом: в jsdom нет полноценного PointerEvent. */
function pointer(type: string, pointerType: 'mouse' | 'touch'): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
}

const tooltip = () => document.querySelector<HTMLElement>('[role="tooltip"]');

describe('Hint', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<Host>>;
  let button: HTMLButtonElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    button = fixture.nativeElement.querySelector('button');
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture.destroy();
  });

  function keyboardFocus(target: HTMLElement = button): void {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    target.focus();
  }

  function mouseFocus(target: HTMLElement = button): void {
    document.dispatchEvent(new Event('pointerdown'));
    target.focus();
  }

  it('стороны: заданная, противоположная, затем остальные', () => {
    const sides = (d: Parameters<typeof hintPositions>[0]) =>
      hintPositions(d).map((p) => `${p.originX}-${p.originY}`);
    expect(sides('top')).toEqual(['center-top', 'center-bottom', 'start-center', 'end-center']);
    expect(sides('start')).toEqual(['start-center', 'end-center', 'center-top', 'center-bottom']);
  });

  it('наведение мышью: до задержки подсказки нет, после — есть и описывает кнопку', () => {
    button.dispatchEvent(pointer('pointerenter', 'mouse'));
    vi.advanceTimersByTime(HINT_SHOW_DELAY - 1);
    expect(tooltip()).toBeNull();

    vi.advanceTimersByTime(1);
    const hint = tooltip();
    expect(hint?.textContent?.trim()).toBe('Удалить пункт');
    expect(hint?.id).toMatch(/^fb-hint-\d+$/);
    expect(button.getAttribute('aria-describedby')).toBe(`error-1 ${hint?.id}`);

    button.dispatchEvent(pointer('pointerleave', 'mouse'));
    vi.advanceTimersByTime(HINT_HIDE_DELAY);
    expect(tooltip()).toBeNull();
    expect(button.getAttribute('aria-describedby')).toBe('error-1');
  });

  it('касание подсказку не показывает', () => {
    button.dispatchEvent(pointer('pointerenter', 'touch'));
    vi.advanceTimersByTime(HINT_SHOW_DELAY * 2);
    expect(tooltip()).toBeNull();
  });

  it('строка выводится текстом, разметка не срабатывает', async () => {
    fixture.componentInstance.text.set('<img src=x onerror="alert(1)">');
    await vi.runAllTimersAsync();
    keyboardFocus();
    const hint = tooltip();
    expect(hint?.textContent?.trim()).toBe('<img src=x onerror="alert(1)">');
    expect(hint?.querySelector('img')).toBeNull();
  });

  it('фокус с клавиатуры показывает сразу, фокус мышью — нет', () => {
    mouseFocus();
    vi.advanceTimersByTime(HINT_SHOW_DELAY * 2);
    expect(tooltip()).toBeNull();

    button.blur();
    keyboardFocus();
    expect(tooltip()).not.toBeNull();
    button.blur();
    vi.advanceTimersByTime(HINT_HIDE_DELAY);
    expect(tooltip()).toBeNull();
  });

  it('фокус вложенного элемента подсказку не открывает', () => {
    keyboardFocus(button.querySelector('input') as HTMLInputElement);
    expect(tooltip()).toBeNull();
  });

  it('уход курсора не прячет подсказку, открытую фокусом', () => {
    keyboardFocus();
    button.dispatchEvent(pointer('pointerenter', 'mouse'));
    button.dispatchEvent(pointer('pointerleave', 'mouse'));
    vi.advanceTimersByTime(HINT_HIDE_DELAY * 2);
    expect(tooltip()).not.toBeNull();
  });

  it('Esc закрывает подсказку и не доходит до слушателя выше', () => {
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    keyboardFocus();
    outer.mockClear();

    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tooltip()).toBeNull();
    expect(outer).not.toHaveBeenCalled();

    // Подсказка закрыта — Esc снова идёт дальше.
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(outer).toHaveBeenCalledOnce();
    document.removeEventListener('keydown', outer);
  });

  it('уничтожение при открытой подсказке убирает пузырь без ошибок', () => {
    keyboardFocus();
    expect(tooltip()).not.toBeNull();
    expect(() => fixture.destroy()).not.toThrow();
    expect(tooltip()).toBeNull();
    vi.advanceTimersByTime(HINT_HIDE_DELAY * 2);
  });
});
