import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Button, ButtonVariant } from './button';

@Component({
  imports: [Button],
  template: `
    <button fbButton [variant]="variant()" [disabled]="disabled()" [loading]="loading()">
      Кнопка
    </button>
    <a fbButton href="#x" [disabled]="disabled()">Ссылка</a>
  `,
})
class Host {
  readonly variant = signal<ButtonVariant>('accent');
  readonly disabled = signal(false);
  readonly loading = signal(false);
}

describe('Button', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      button: el.querySelector('button') as HTMLButtonElement,
      link: el.querySelector('a') as HTMLAnchorElement,
    };
  }

  it('по умолчанию type="button" и размер по виду', () => {
    const { button } = setup();
    expect(button.type).toBe('button');
    expect(button.classList).toContain('fb-button--accent');
    expect(button.classList).toContain('fb-button--size-lg');
  });

  it('текстовая кнопка без минимальной высоты', async () => {
    const { fixture, host, button } = setup();
    host.variant.set('text');
    await fixture.whenStable();
    expect(button.classList).toContain('fb-button--size-sm');
  });

  it('ожидание выключает кнопку и ставит aria-busy', async () => {
    const { fixture, host, button } = setup();
    host.loading.set(true);
    await fixture.whenStable();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelector('.fb-button__spinner')).not.toBeNull();
  });

  it('выключенная ссылка — aria-disabled и вне порядка Tab', async () => {
    const { fixture, host, link } = setup();
    host.disabled.set(true);
    await fixture.whenStable();
    expect(link.getAttribute('aria-disabled')).toBe('true');
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(link.hasAttribute('disabled')).toBe(false);
  });
});
