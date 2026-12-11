import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Badge, BadgeAppearance, BadgeKind, BadgeSize, BadgeTone } from './badge';

@Component({
  imports: [Badge],
  template: `
    <fb-badge
      [tone]="tone()"
      [kind]="kind()"
      [size]="size()"
      [appearance]="appearance()"
      [strong]="strong()"
      [dot]="dot()"
      [wrap]="wrap()"
      >Метка</fb-badge
    >
  `,
})
class Host {
  readonly tone = signal<BadgeTone>('neutral');
  readonly kind = signal<BadgeKind>('label');
  readonly size = signal<BadgeSize>('lg');
  readonly appearance = signal<BadgeAppearance>('soft');
  readonly strong = signal<boolean | undefined>(undefined);
  readonly dot = signal(false);
  readonly wrap = signal(false);
}

describe('Badge', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const badge = (fixture.nativeElement as HTMLElement).querySelector('fb-badge') as HTMLElement;
    return { fixture, host: fixture.componentInstance, badge };
  }

  it('по умолчанию — нейтральная пилюля lg с фоном, не жирная, без точки', () => {
    const { badge } = setup();
    expect(badge.classList).toContain('fb-badge--label');
    expect(badge.classList).toContain('fb-badge--neutral');
    expect(badge.classList).toContain('fb-badge--soft');
    expect(badge.classList).toContain('fb-badge--size-lg');
    expect(badge.classList).not.toContain('fb-badge--strong');
    expect(badge.querySelector('.fb-badge__dot')).toBeNull();
    expect(badge.textContent?.trim()).toBe('Метка');
  });

  it('тёмная — жирная по умолчанию, strong=false это отменяет', async () => {
    const { fixture, host, badge } = setup();
    host.tone.set('dark');
    await fixture.whenStable();
    expect(badge.classList).toContain('fb-badge--strong');
    host.strong.set(false);
    await fixture.whenStable();
    expect(badge.classList).not.toContain('fb-badge--strong');
  });

  it('strong работает у любого тона', async () => {
    const { fixture, host, badge } = setup();
    host.tone.set('good');
    host.strong.set(true);
    await fixture.whenStable();
    expect(badge.classList).toContain('fb-badge--strong');
  });

  it('счётчик — только свой класс, тон и размер не действуют', async () => {
    const { fixture, host, badge } = setup();
    host.kind.set('count');
    host.tone.set('danger');
    host.dot.set(true);
    await fixture.whenStable();
    expect(badge.className).toBe('fb-badge fb-badge--count');
    expect(badge.querySelector('.fb-badge__dot')).toBeNull();
  });

  it('точка, рамка, размер и перенос попадают в разметку', async () => {
    const { fixture, host, badge } = setup();
    host.dot.set(true);
    host.appearance.set('outline');
    host.size.set('sm');
    host.wrap.set(true);
    await fixture.whenStable();
    expect(badge.querySelector('.fb-badge__dot')?.getAttribute('aria-hidden')).toBe('true');
    expect(badge.classList).toContain('fb-badge--outline');
    expect(badge.classList).toContain('fb-badge--size-sm');
    expect(badge.classList).toContain('fb-badge--wrap');
  });
});
