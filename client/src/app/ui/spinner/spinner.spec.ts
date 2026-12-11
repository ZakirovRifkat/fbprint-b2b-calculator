import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Spinner, SpinnerSize, SpinnerTone } from './spinner';

@Component({
  imports: [Spinner],
  template: `<fb-spinner [size]="size()" [tone]="tone()" [label]="label()" />`,
})
class Host {
  readonly size = signal<SpinnerSize>('md');
  readonly tone = signal<SpinnerTone>('on-light');
  readonly label = signal('');
}

describe('Spinner', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = (fixture.nativeElement as HTMLElement).querySelector('fb-spinner') as HTMLElement;
    return { fixture, host: fixture.componentInstance, el };
  }

  it('по умолчанию скрыт от диктора, без role и подписи', () => {
    const { el } = setup();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.querySelector('.visually-hidden')).toBeNull();
    expect(el.classList).toContain('fb-spinner--md');
    expect(el.classList).toContain('fb-spinner--on-light');
  });

  it('с подписью — role="status" и скрытый текст', async () => {
    const { fixture, host, el } = setup();
    host.label.set('Загрузка');
    await fixture.whenStable();
    expect(el.getAttribute('role')).toBe('status');
    expect(el.hasAttribute('aria-hidden')).toBe(false);
    expect(el.querySelector('.visually-hidden')?.textContent?.trim()).toBe('Загрузка');
  });

  it('подпись из одних пробелов скрывает кружок', async () => {
    const { fixture, host, el } = setup();
    host.label.set('   ');
    await fixture.whenStable();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.querySelector('.visually-hidden')).toBeNull();
  });

  it('размер и тон независимы', async () => {
    const { fixture, host, el } = setup();
    host.size.set('sm');
    host.tone.set('accent');
    await fixture.whenStable();
    expect(el.classList).toContain('fb-spinner--sm');
    expect(el.classList).toContain('fb-spinner--accent');
    expect(el.classList).not.toContain('fb-spinner--md');
  });
});
