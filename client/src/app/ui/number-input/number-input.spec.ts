import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { provideFbprintTheme } from '../../../theme/provide-fbprint-theme';
import { addStep, clampNumber, NumberInput } from './number-input';

describe('addStep', () => {
  it('складывает без хвостов двоичной дроби', () => {
    expect(addStep(0.1, 0.2)).toBe(0.3);
    expect(addStep(1.15, -0.05)).toBe(1.1);
    expect(addStep(4000, 1000)).toBe(5000);
  });
});

describe('clampNumber', () => {
  it('держит значение в границах, null — без границы', () => {
    expect(clampNumber(5, 10, null)).toBe(10);
    expect(clampNumber(50, null, 20)).toBe(20);
    expect(clampNumber(-5, null, null)).toBe(-5);
  });
});

@Component({
  imports: [NumberInput, ReactiveFormsModule],
  template: `
    <fb-number-input
      [formControl]="control"
      [step]="step()"
      [min]="min()"
      [max]="max()"
      [decimals]="decimals()"
    />
  `,
})
class Host {
  readonly control = new FormControl<number | null>(null);
  readonly step = signal(1000);
  readonly min = signal<number | null>(0);
  readonly max = signal<number | null>(5000);
  readonly decimals = signal(0);
}

describe('NumberInput', () => {
  async function setup(value: number | null = null, init?: (host: Host) => void) {
    TestBed.configureTestingModule({ providers: [provideFbprintTheme()] });
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    init?.(host);
    host.control.setValue(value);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('input') as HTMLInputElement;
    const [minus, plus] = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.fb-number-input__step'),
    );
    const stable = () => fixture.whenStable();
    return { fixture, host, el, input, minus, plus, stable };
  }

  it('значение контрола показывается с разрядами', async () => {
    const { input } = await setup(4000);
    expect(input.value).toMatch(/^4\s000$/);
  });

  it('«+» с пустого поля считает его нулём и пишет число в контрол', async () => {
    const { host, plus, stable } = await setup();
    plus.click();
    await stable();
    expect(host.control.value).toBe(1000);
  });

  it('без верхней границы начинает шаг от текущего целого числа', async () => {
    const { host, plus, stable } = await setup(4000, (h) => h.max.set(null));
    plus.click();
    await stable();
    expect(host.control.value).toBe(5000);
    plus.click();
    await stable();
    expect(host.control.value).toBe(6000);
  });

  it('кнопки не выходят за границы и выключаются на них', async () => {
    const { host, input, minus, plus, stable } = await setup(4000);
    plus.click();
    await stable();
    plus.click();
    await stable();
    expect(host.control.value).toBe(5000);
    expect(input.value).toMatch(/^5\s000$/);
    expect(plus.disabled).toBe(true);
    expect(minus.disabled).toBe(false);

    host.control.setValue(0);
    await stable();
    expect(minus.disabled).toBe(true);
    expect(plus.disabled).toBe(false);
  });

  it('стрелки меняют число на шаг', async () => {
    const { host, input, stable } = await setup(2000);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await stable();
    expect(host.control.value).toBe(3000);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await stable();
    expect(host.control.value).toBe(1000);
  });

  it('выключенный контрол выключает поле и обе кнопки', async () => {
    const { host, input, minus, plus, stable } = await setup(2000);
    host.control.disable();
    await stable();
    expect(input.disabled).toBe(true);
    expect(minus.disabled).toBe(true);
    expect(plus.disabled).toBe(true);
  });

  it('дробный шаг при decimals > 0', async () => {
    const { host, input, plus, stable } = await setup(1.5, (h) => {
      h.decimals.set(2);
      h.step.set(0.25);
    });
    expect(input.value).toBe('1,5');
    plus.click();
    await stable();
    expect(host.control.value).toBe(1.75);
    expect(input.value).toBe('1,75');
  });
});
