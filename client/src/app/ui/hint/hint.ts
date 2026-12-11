import { Directionality } from '@angular/cdk/bidi';
import {
  ConnectedPosition,
  FlexibleConnectedPositionStrategy,
  OverlayRef,
  createFlexibleConnectedPositionStrategy,
  createOverlayRef,
  createRepositionScrollStrategy,
} from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { DOCUMENT } from '@angular/common';
import {
  ComponentRef,
  DestroyRef,
  Directive,
  ElementRef,
  Injectable,
  Injector,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { HintBubble, HintContent } from './hint-bubble';

export type { HintContent } from './hint-bubble';

/**
 * С какой стороны элемента появляется подсказка:
 * - `top` — сверху;
 * - `bottom` — снизу;
 * - `start` — перед элементом по направлению письма: слева при письме слева направо,
 *   справа — при письме справа налево (направление берётся из `Directionality` CDK);
 * - `end` — после элемента по направлению письма.
 *
 * Если с этой стороны не хватает места, подсказка встаёт с противоположной.
 */
export type HintDirection = 'top' | 'bottom' | 'start' | 'end';

/** Задержка показа при наведении, мс: короткая, чтобы подсказка не мигала при проходе мыши. */
export const HINT_SHOW_DELAY = 200;
/** Задержка скрытия, мс: успеть перевести курсор с элемента на саму подсказку. */
export const HINT_HIDE_DELAY = 100;

// Зазор между элементом и пузырём, px. = --space-2; CDK принимает только число.
const GAP = 8;

const POSITIONS: Record<HintDirection, ConnectedPosition> = {
  top: { originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -GAP },
  bottom: {
    originX: 'center',
    originY: 'bottom',
    overlayX: 'center',
    overlayY: 'top',
    offsetY: GAP,
  },
  start: {
    originX: 'start',
    originY: 'center',
    overlayX: 'end',
    overlayY: 'center',
    offsetX: -GAP,
  },
  end: { originX: 'end', originY: 'center', overlayX: 'start', overlayY: 'center', offsetX: GAP },
};

const OPPOSITE: Record<HintDirection, HintDirection> = {
  top: 'bottom',
  bottom: 'top',
  start: 'end',
  end: 'start',
};

/** Порядок сторон для CDK: заданная, противоположная, затем остальные. */
export function hintPositions(direction: HintDirection): ConnectedPosition[] {
  const order: HintDirection[] = [direction, OPPOSITE[direction]];
  for (const side of ['top', 'bottom', 'start', 'end'] as const) {
    if (!order.includes(side)) {
      order.push(side);
    }
  }
  return order.map((side) => POSITIONS[side]);
}

/**
 * Каким был последний ввод на странице: клавиатура или указатель.
 * Нужен, чтобы фокус от мыши или касания не открывал подсказку: `:focus-visible`
 * у полей ввода истинен и после клика.
 */
@Injectable({ providedIn: 'root' })
class InputModality {
  keyboard = false;

  constructor() {
    const doc = inject(DOCUMENT);
    doc.addEventListener('keydown', () => (this.keyboard = true), true);
    doc.addEventListener('pointerdown', () => (this.keyboard = false), true);
  }
}

let nextId = 0;

/**
 * Всплывающая подсказка: `<button fbButton fbHint="Удалить пункт">…</button>`.
 * Замена нативного `title` (BTN-19).
 *
 * - Наведение мышью или пером показывает подсказку через 200 мс.
 * - Фокус с клавиатуры показывает её сразу. Фокус от мыши или касания — нет.
 *   Считается фокус только самого элемента, не вложенных в него.
 * - Прячется, когда нет ни наведения, ни фокуса, и по Esc. Esc, закрывший подсказку,
 *   дальше не идёт: открытое окно под ней не закроется.
 * - Пока видна, элемент описан ею через `aria-describedby`; чужие `id` в атрибуте сохраняются.
 * - На сенсорном экране подсказка не показывается совсем и не мешает нажатию.
 *   Поэтому она не заменяет подпись: у кнопки-иконки обязателен `aria-label`.
 *
 * Пузырь выводится в слое CDK Overlay поверх страницы.
 */
@Directive({
  selector: '[fbHint]',
  host: {
    '(pointerenter)': 'onPointerEnter($event)',
    '(pointerleave)': 'onPointerLeave($event)',
    '(focus)': 'onFocus()',
    '(blur)': 'onBlur()',
  },
})
export class Hint {
  /**
   * Текст подсказки или шаблон (`TemplateRef`) для подсказки с разметкой.
   * Строка выводится как текст, не HTML. Пустая строка или `null` — подсказки нет.
   */
  readonly fbHint = input<HintContent>(null);
  /** Сторона, с которой появляется подсказка. По умолчанию сверху. */
  readonly fbHintDirection = input<HintDirection>('top');

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly dir = inject(Directionality, { optional: true });
  private readonly modality = inject(InputModality);
  private readonly id = `fb-hint-${nextId++}`;

  private hovered = false;
  private focused = false;
  private bubbleHovered = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private overlay: OverlayRef | null = null;
  private strategy: FlexibleConnectedPositionStrategy | null = null;
  private bubble: ComponentRef<HintBubble> | null = null;

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      // Первый Esc закрывает только подсказку.
      event.stopPropagation();
      event.preventDefault();
      this.hovered = false;
      this.focused = false;
      this.bubbleHovered = false;
      this.close();
    }
  };

  constructor() {
    effect(() => {
      const content = this.fbHint();
      untracked(() => {
        if (!content) {
          this.close();
        } else {
          this.bubble?.setInput('content', content);
        }
      });
    });
    effect(() => {
      const positions = hintPositions(this.fbHintDirection());
      untracked(() => {
        this.strategy?.withPositions(positions);
        this.overlay?.updatePosition();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.close();
      this.overlay?.dispose();
      this.overlay = null;
    });
  }

  protected onPointerEnter(event: PointerEvent): void {
    // Касание не показывает подсказку: на телефоне она мешала бы нажатию.
    if (event.pointerType === 'touch') {
      return;
    }
    this.hovered = true;
    this.schedule(() => this.open(), HINT_SHOW_DELAY);
  }

  protected onPointerLeave(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      return;
    }
    this.hovered = false;
    this.scheduleClose();
  }

  protected onFocus(): void {
    if (!this.modality.keyboard) {
      return;
    }
    this.focused = true;
    this.clearTimer();
    this.open();
  }

  protected onBlur(): void {
    this.focused = false;
    this.scheduleClose();
  }

  private open(): void {
    const content = this.fbHint();
    if (!content || this.bubble) {
      return;
    }
    const overlay = this.overlay ?? this.createOverlay();
    overlay.setDirection(this.dir?.value ?? 'ltr');
    this.bubble = overlay.attach(new ComponentPortal(HintBubble));
    this.bubble.setInput('bubbleId', this.id);
    this.bubble.setInput('content', content);
    this.bubble.instance.hoveredChange.subscribe((hovered) => {
      this.bubbleHovered = hovered;
      if (!hovered) {
        this.scheduleClose();
      } else {
        this.clearTimer();
      }
    });
    this.bubble.changeDetectorRef.detectChanges();
    overlay.updatePosition();

    const ids = this.describedBy().filter((item) => item !== this.id);
    this.el.setAttribute('aria-describedby', [...ids, this.id].join(' '));
    // Слушаем Esc только пока подсказка открыта; в фазе захвата — раньше окон и полей.
    this.doc.addEventListener('keydown', this.onKeydown, true);
  }

  private close(): void {
    this.clearTimer();
    if (!this.bubble) {
      return;
    }
    this.doc.removeEventListener('keydown', this.onKeydown, true);
    this.overlay?.detach();
    this.bubble = null;
    this.bubbleHovered = false;

    const ids = this.describedBy().filter((item) => item !== this.id);
    if (ids.length) {
      this.el.setAttribute('aria-describedby', ids.join(' '));
    } else {
      this.el.removeAttribute('aria-describedby');
    }
  }

  /** Прячем только когда нет ни наведения (на элемент или пузырь), ни фокуса. */
  private scheduleClose(): void {
    if (this.hovered || this.focused || this.bubbleHovered) {
      return;
    }
    this.schedule(() => this.close(), HINT_HIDE_DELAY);
  }

  private createOverlay(): OverlayRef {
    this.strategy = createFlexibleConnectedPositionStrategy(this.injector, this.el)
      .withPositions(hintPositions(this.fbHintDirection()))
      .withViewportMargin(GAP)
      .withPush(true);
    this.overlay = createOverlayRef(this.injector, {
      positionStrategy: this.strategy,
      scrollStrategy: createRepositionScrollStrategy(this.injector),
      direction: this.dir?.value ?? 'ltr',
      maxWidth: '100%',
      panelClass: 'fb-hint-pane',
    });
    return this.overlay;
  }

  private schedule(action: () => void, delay: number): void {
    this.clearTimer();
    this.timer = setTimeout(action, delay);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private describedBy(): string[] {
    return (this.el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  }
}
