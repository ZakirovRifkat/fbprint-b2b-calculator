import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  Skeleton,
  SkeletonLength,
  SkeletonLineSize,
  SkeletonRadius,
  SkeletonShape,
  SkeletonTone,
} from './skeleton';

@Component({
  imports: [Skeleton],
  template: `
    <fb-skeleton
      [shape]="shape()"
      [lineSize]="lineSize()"
      [width]="width()"
      [height]="height()"
      [radius]="radius()"
      [tone]="tone()"
      [pulse]="pulse()"
    />
  `,
})
class Host {
  readonly shape = signal<SkeletonShape>('line');
  readonly lineSize = signal<SkeletonLineSize>('sm');
  readonly width = signal<SkeletonLength | null>(null);
  readonly height = signal<SkeletonLength | null>(null);
  readonly radius = signal<SkeletonRadius | undefined>(undefined);
  readonly tone = signal<SkeletonTone>('tint');
  readonly pulse = signal(true);
}

describe('Skeleton', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = (fixture.nativeElement as HTMLElement).querySelector('fb-skeleton') as HTMLElement;
    return { fixture, host: fixture.componentInstance, el };
  }

  it('по умолчанию строка 12 px во всю ширину, пилюля, мерцает, скрыта от диктора', () => {
    const { el } = setup();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.classList).toContain('fb-skeleton--line');
    expect(el.classList).toContain('fb-skeleton--line-sm');
    expect(el.classList).toContain('fb-skeleton--radius-pill');
    expect(el.classList).toContain('fb-skeleton--tint');
    expect(el.classList).toContain('fb-skeleton--pulse');
    expect(el.style.width).toBe('100%');
    expect(el.style.height).toBe('');
  });

  it('число и строка из цифр — пиксели, другая строка — как есть', async () => {
    const { fixture, host, el } = setup();
    host.width.set(120);
    host.height.set('2rem');
    await fixture.whenStable();
    expect(el.style.width).toBe('120px');
    expect(el.style.height).toBe('2rem');
    host.height.set('160');
    await fixture.whenStable();
    expect(el.style.height).toBe('160px');
  });

  it('крупная строка', async () => {
    const { fixture, host, el } = setup();
    host.lineSize.set('lg');
    await fixture.whenStable();
    expect(el.classList).toContain('fb-skeleton--line-lg');
  });

  it('блок по умолчанию 96 px высотой и без скругления', async () => {
    const { fixture, host, el } = setup();
    host.shape.set('block');
    await fixture.whenStable();
    expect(el.classList).toContain('fb-skeleton--block');
    expect(el.classList).toContain('fb-skeleton--radius-none');
    expect(el.classList).not.toContain('fb-skeleton--line-sm');
    expect(el.style.height).toBe('96px');
  });

  it('круг: 44 px, круглый, высота не задаётся', async () => {
    const { fixture, host, el } = setup();
    host.shape.set('circle');
    await fixture.whenStable();
    expect(el.style.width).toBe('44px');
    expect(el.classList).toContain('fb-skeleton--radius-round');
    host.width.set(32);
    host.height.set(80);
    await fixture.whenStable();
    expect(el.style.width).toBe('32px');
    expect(el.style.height).toBe('');
  });

  it('радиус, тон и мерцание задаются входами', async () => {
    const { fixture, host, el } = setup();
    host.shape.set('block');
    host.radius.set('md');
    host.tone.set('paper-soft');
    host.pulse.set(false);
    await fixture.whenStable();
    expect(el.classList).toContain('fb-skeleton--radius-md');
    expect(el.classList).toContain('fb-skeleton--paper-soft');
    expect(el.classList).not.toContain('fb-skeleton--pulse');
  });
});
