import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IconButton, IconButtonSize, IconButtonVariant } from './icon-button';

@Component({
  imports: [IconButton],
  template: `
    <button
      fbIconButton
      [ariaLabel]="label()"
      [hint]="hint()"
      [variant]="variant()"
      [size]="size()"
      [growOnPhone]="grow()"
      [disabled]="disabled()"
      [loading]="loading()"
      (click)="clicks.set(clicks() + 1)"
    >
      <span class="glyph">×</span>
    </button>
  `,
})
class Host {
  readonly label = signal('Удалить пункт 1');
  readonly hint = signal<string | undefined>(undefined);
  readonly variant = signal<IconButtonVariant>('outline');
  readonly size = signal<IconButtonSize | undefined>(undefined);
  readonly grow = signal(false);
  readonly disabled = signal(false);
  readonly loading = signal(false);
  readonly clicks = signal(0);
}

describe('IconButton', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      button: el.querySelector('button') as HTMLButtonElement,
    };
  }

  it('ставит aria-label, type="button" и не ставит title без подсказки', () => {
    const { button } = setup();
    expect(button.getAttribute('aria-label')).toBe('Удалить пункт 1');
    expect(button.type).toBe('button');
    expect(button.hasAttribute('title')).toBe(false);
  });

  it('подсказка уходит в title', async () => {
    const { fixture, host, button } = setup();
    host.hint.set('Удалить пункт');
    await fixture.whenStable();
    expect(button.title).toBe('Удалить пункт');
  });

  it('рамочный вид по умолчанию — круг 40 px с иконкой 21 px', () => {
    const { button } = setup();
    expect(button.classList).toContain('fb-icon-button--outline');
    expect(button.classList).toContain('fb-icon-button--size-md');
    expect(button.classList).toContain('fb-icon-button--round');
    expect(button.classList).toContain('fb-icon-button--icon-md');
  });

  it('ghost-danger по умолчанию — квадрат 44 px с иконкой 18 px, размер можно задать', async () => {
    const { fixture, host, button } = setup();
    host.variant.set('ghost-danger');
    await fixture.whenStable();
    expect(button.classList).toContain('fb-icon-button--size-lg');
    expect(button.classList).toContain('fb-icon-button--square');
    expect(button.classList).toContain('fb-icon-button--icon-sm');
    host.size.set('sm');
    await fixture.whenStable();
    expect(button.classList).toContain('fb-icon-button--size-sm');
  });

  it('выключенная кнопка не нажимается', async () => {
    const { fixture, host, button } = setup();
    host.disabled.set(true);
    await fixture.whenStable();
    expect(button.disabled).toBe(true);
    button.click();
    expect(host.clicks()).toBe(0);
  });

  it('ожидание выключает кнопку, ставит aria-busy и показывает кружок', async () => {
    const { fixture, host, button } = setup();
    host.loading.set(true);
    await fixture.whenStable();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelector('.fb-icon-button__spinner')).not.toBeNull();
  });

  it('обёртка иконки скрыта от диктора', () => {
    const { button } = setup();
    expect(button.querySelector('.fb-icon-button__icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('growOnPhone ставит класс роста на телефоне', async () => {
    const { fixture, host, button } = setup();
    expect(button.classList).not.toContain('fb-icon-button--grow');
    host.grow.set(true);
    await fixture.whenStable();
    expect(button.classList).toContain('fb-icon-button--grow');
  });
});
