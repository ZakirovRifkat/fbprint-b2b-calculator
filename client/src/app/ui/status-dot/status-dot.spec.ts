import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StatusDot, StatusDotTone } from './status-dot';

@Component({
  imports: [StatusDot],
  template: `
    <fb-status-dot [tone]="tone()" [pulse]="pulse()" [label]="label()">{{ text() }}</fb-status-dot>
  `,
})
class Host {
  readonly tone = signal<StatusDotTone>('neutral');
  readonly pulse = signal(false);
  readonly label = signal('');
  readonly text = signal('');
}

describe('StatusDot', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = (fixture.nativeElement as HTMLElement).querySelector('fb-status-dot') as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      el,
      dot: el.querySelector('.fb-status-dot__dot') as HTMLElement,
    };
  }

  it('по умолчанию — серая, без пульса, точка скрыта от диктора', () => {
    const { el, dot } = setup();
    expect(el.classList).toContain('fb-status-dot--neutral');
    expect(el.classList).not.toContain('fb-status-dot--pulse');
    expect(dot.getAttribute('aria-hidden')).toBe('true');
    expect(el.textContent?.trim()).toBe('');
  });

  it('тон и пульс попадают в классы', async () => {
    const { fixture, host, el } = setup();
    host.tone.set('attention');
    host.pulse.set(true);
    await fixture.whenStable();
    expect(el.classList).toContain('fb-status-dot--attention');
    expect(el.classList).toContain('fb-status-dot--pulse');
  });

  it('label — подпись только для диктора', async () => {
    const { fixture, host, el } = setup();
    host.label.set('Обновлено в 18:05');
    await fixture.whenStable();
    expect(el.querySelector('.visually-hidden')?.textContent).toBe('Обновлено в 18:05');
  });

  it('содержимое — видимая подпись', async () => {
    const { fixture, host, el } = setup();
    host.text.set('Демо-режим');
    await fixture.whenStable();
    expect(el.querySelector('.visually-hidden')).toBeNull();
    expect(el.textContent?.trim()).toBe('Демо-режим');
  });
});
