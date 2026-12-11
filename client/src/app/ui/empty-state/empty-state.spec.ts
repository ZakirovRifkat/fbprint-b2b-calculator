import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  EmptyLabel,
  EmptyState,
  EmptyStateAction,
  EmptyStateDensity,
  EmptyStateHeadingLevel,
  EmptyStateImage,
  EmptyStateVariant,
} from './empty-state';

@Component({
  imports: [EmptyState, EmptyStateImage, EmptyStateAction, EmptyLabel],
  template: `
    <fb-empty-state
      [variant]="variant()"
      [heading]="heading()"
      [density]="density()"
      [small]="small()"
      [text]="text()"
      [headingLevel]="level()"
      [framed]="framed()"
      [announce]="announce()"
    >
      @if (withImage()) {
        <fb-empty-label fbEmptyStateImage />
      }
      @if (withAction()) {
        <button type="button" fbEmptyStateAction>Сбросить</button>
      }
    </fb-empty-state>
  `,
})
class Host {
  readonly variant = signal<EmptyStateVariant>('empty');
  readonly heading = signal('');
  readonly density = signal<EmptyStateDensity>('comfortable');
  readonly small = signal(false);
  readonly text = signal('');
  readonly level = signal<EmptyStateHeadingLevel>(null);
  readonly framed = signal(false);
  readonly announce = signal(false);
  readonly withImage = signal(false);
  readonly withAction = signal(false);
}

describe('EmptyState', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      block: el.querySelector('fb-empty-state') as HTMLElement,
    };
  }

  it('без входов и слотов — ничего лишнего', () => {
    const { block } = setup();
    expect(block.classList).toContain('fb-empty-state--empty');
    expect(block.querySelector('.fb-empty-state__title')).toBeNull();
    expect(block.querySelector('.fb-empty-state__text')).toBeNull();
    expect(block.querySelector('.fb-empty-state__image')).toBeNull();
    expect(block.querySelector('.fb-empty-state__actions')).toBeNull();
    expect(block.getAttribute('role')).toBeNull();
    expect(block.classList).toContain('fb-empty-state--comfortable');
    expect(block.classList).toContain('fb-empty-state--align-start');
    expect(block.hasAttribute('title')).toBe(false);
  });

  it('плотность и мелкий текст — свои классы', async () => {
    const { fixture, host, block } = setup();
    host.density.set('inline');
    host.small.set(true);
    await fixture.whenStable();
    expect(block.classList).toContain('fb-empty-state--inline');
    expect(block.classList).toContain('fb-empty-state--small');
  });

  it('заголовок по умолчанию — абзац, с уровнем — заголовок', async () => {
    const { fixture, host, block } = setup();
    host.heading.set('Пока пусто');
    host.text.set('Текст');
    await fixture.whenStable();
    expect(block.querySelector('p.fb-empty-state__title')?.textContent).toBe('Пока пусто');
    expect(block.querySelector('.fb-empty-state__text')?.textContent).toBe('Текст');
    host.level.set(3);
    await fixture.whenStable();
    expect(block.querySelector('h3.fb-empty-state__title')).not.toBeNull();
  });

  it('рисунок скрыт от диктора (EMPTY-14)', async () => {
    const { fixture, host, block } = setup();
    host.withImage.set(true);
    await fixture.whenStable();
    const image = block.querySelector('.fb-empty-state__image');
    expect(image?.getAttribute('aria-hidden')).toBe('true');
    expect(image?.querySelector('fb-empty-label')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('кнопка действия попадает в свой ряд', async () => {
    const { fixture, host, block } = setup();
    host.withAction.set(true);
    await fixture.whenStable();
    expect(block.querySelector('.fb-empty-state__actions button')?.textContent).toBe('Сбросить');
  });

  it('вид, рамка и объявление диктору (EMPTY-15)', async () => {
    const { fixture, host, block } = setup();
    host.variant.set('not-found');
    host.framed.set(true);
    host.announce.set(true);
    await fixture.whenStable();
    expect(block.classList).toContain('fb-empty-state--not-found');
    expect(block.classList).toContain('fb-empty-state--framed');
    expect(block.getAttribute('role')).toBe('status');
  });
});
