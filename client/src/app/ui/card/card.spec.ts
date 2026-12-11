import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Card, CardFooter, CardHeader, CardHeadingLevel, CardPadding } from './card';

@Component({
  imports: [Card, CardHeader, CardFooter],
  template: `
    <fb-card
      [heading]="heading()"
      [subheading]="subheading()"
      [headingLevel]="level()"
      [padding]="padding()"
      [interactive]="interactive()"
      (activate)="activations = activations + 1"
    >
      @if (withHeader()) {
        <span fbCardHeader>Справа</span>
      }
      Содержимое
      <span class="text">Текст</span>
      @if (withFooter()) {
        <div fbCardFooter>
          <input aria-label="Поле" />
          <button type="button">Кнопка</button>
        </div>
      }
    </fb-card>
    <fb-card role="region" heading="С ролью" />
    <fb-card>
      <div><span fbCardFooter>Глубоко</span></div>
    </fb-card>
  `,
})
class Host {
  readonly heading = signal('');
  readonly subheading = signal('');
  readonly level = signal<CardHeadingLevel>(2);
  readonly padding = signal<CardPadding>('default');
  readonly interactive = signal(false);
  readonly withHeader = signal(false);
  readonly withFooter = signal(false);
  activations = 0;
}

describe('Card', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const cards = el.querySelectorAll('fb-card');
    return {
      fixture,
      host: fixture.componentInstance,
      card: cards[0] as HTMLElement,
      region: cards[1] as HTMLElement,
      deep: cards[2] as HTMLElement,
    };
  }

  function key(target: HTMLElement, type: 'keydown' | 'keyup', value: string, repeat = false) {
    const event = new KeyboardEvent(type, { key: value, repeat, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  }

  it('без заголовка и слотов — только содержимое, без роли и подписи', () => {
    const { card } = setup();
    expect(card.querySelector('.fb-card__header')).toBeNull();
    expect(card.querySelector('.fb-card__footer')).toBeNull();
    expect(card.querySelector('.fb-card__body')?.textContent).toContain('Содержимое');
    expect(card.getAttribute('role')).toBeNull();
    expect(card.getAttribute('tabindex')).toBeNull();
    expect(card.getAttribute('aria-labelledby')).toBeNull();
    expect(card.classList).toContain('fb-card--padding-default');
  });

  it('заголовок нужного уровня и подзаголовок; родного title на хосте нет', async () => {
    const { fixture, host, card } = setup();
    host.heading.set('Заголовок');
    host.subheading.set('Подзаголовок');
    host.level.set(3);
    await fixture.whenStable();
    expect(card.querySelector('h3')?.textContent).toBe('Заголовок');
    expect(card.querySelector('h2')).toBeNull();
    expect(card.querySelector('.fb-card__subtitle')?.textContent).toBe('Подзаголовок');
    expect(card.hasAttribute('title')).toBe(false);
  });

  it('с ролью на теге — aria-labelledby на уникальный id заголовка', () => {
    const { region, card } = setup();
    const id = region.getAttribute('aria-labelledby');
    expect(region.getAttribute('role')).toBe('region');
    expect(id).toMatch(/^fb-card-heading-/);
    expect(region.querySelector(`#${id}`)?.textContent).toBe('С ролью');
    expect(card.querySelector(`#${id}`)).toBeNull();
  });

  it('слоты появляются, только когда переданы прямыми детьми', async () => {
    const { fixture, host, card, deep } = setup();
    host.withHeader.set(true);
    host.withFooter.set(true);
    await fixture.whenStable();
    expect(card.querySelector('.fb-card__header [fbCardHeader]')).not.toBeNull();
    expect(card.querySelector('.fb-card__footer [fbCardFooter]')).not.toBeNull();
    expect(deep.querySelector('.fb-card__footer')).toBeNull();
  });

  it('отступы — свой класс', async () => {
    const { fixture, host, card } = setup();
    host.padding.set('none');
    await fixture.whenStable();
    expect(card.classList).toContain('fb-card--padding-none');
  });

  it('обычная карточка не реагирует на клик и Enter', () => {
    const { host, card } = setup();
    card.click();
    key(card, 'keydown', 'Enter');
    expect(host.activations).toBe(0);
  });

  it('кликабельная: кнопка без aria-labelledby, заголовок — span, клик, Enter и Space по keyup', async () => {
    const { fixture, host, card } = setup();
    host.interactive.set(true);
    host.heading.set('Заголовок');
    await fixture.whenStable();
    expect(card.getAttribute('role')).toBe('button');
    expect(card.getAttribute('tabindex')).toBe('0');
    expect(card.querySelector('h2')).toBeNull();
    expect(card.querySelector('span.fb-card__title')).not.toBeNull();
    // Имя кнопки — весь видимый текст, без aria-labelledby.
    expect(card.getAttribute('aria-labelledby')).toBeNull();

    (card.querySelector('.text') as HTMLElement).click();
    expect(host.activations).toBe(1);
    key(card, 'keydown', 'Enter');
    expect(host.activations).toBe(2);
    key(card, 'keydown', 'Enter', true);
    expect(host.activations).toBe(2);
    expect(key(card, 'keydown', ' ').defaultPrevented).toBe(true);
    expect(host.activations).toBe(2);
    key(card, 'keyup', ' ');
    expect(host.activations).toBe(3);
  });

  it('Enter в поле и клик по кнопке внутри кликабельной карточки её не нажимают', async () => {
    const { fixture, host, card } = setup();
    host.interactive.set(true);
    host.withFooter.set(true);
    await fixture.whenStable();
    key(card.querySelector('input') as HTMLElement, 'keydown', 'Enter');
    (card.querySelector('button') as HTMLElement).click();
    expect(host.activations).toBe(0);
  });
});
