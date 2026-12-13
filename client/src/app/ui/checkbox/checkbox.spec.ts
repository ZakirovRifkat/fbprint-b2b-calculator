import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Checkbox, CheckboxSize } from './checkbox';

@Component({
  imports: [Checkbox, ReactiveFormsModule, FormsModule],
  template: `
    <input
      id="plain"
      type="checkbox"
      fbCheckbox
      [size]="size()"
      [disabled]="disabled()"
      [(indeterminate)]="mixed"
      [invalid]="invalid()"
    />
    <input id="reactive" type="checkbox" fbCheckbox [formControl]="control" />
    <input id="model" type="checkbox" fbCheckbox [(ngModel)]="model" />
  `,
})
class Host {
  readonly size = signal<CheckboxSize>('md');
  readonly disabled = signal(false);
  readonly mixed = signal(false);
  readonly invalid = signal(false);
  readonly control = new FormControl<boolean | null>(false, Validators.requiredTrue);
  model: boolean | undefined = true;
}

describe('Checkbox', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector(`#${id}`) as HTMLInputElement;
    return {
      fixture,
      host: fixture.componentInstance,
      plain: get('plain'),
      reactive: get('reactive'),
      model: get('model'),
    };
  }

  it('без формы нажимается, родной disabled выключает', async () => {
    const { fixture, host, plain } = await setup();
    expect(plain.classList).toContain('fb-checkbox');
    plain.click();
    expect(plain.checked).toBe(true);
    host.disabled.set(true);
    await fixture.whenStable();
    expect(plain.disabled).toBe(true);
  });

  it('размер lg — класс fb-checkbox--lg', async () => {
    const { fixture, host, plain } = await setup();
    expect(plain.classList).not.toContain('fb-checkbox--lg');
    host.size.set('lg');
    await fixture.whenStable();
    expect(plain.classList).toContain('fb-checkbox--lg');
  });

  it('indeterminate: щелчок снимает и пишет false, повторная установка снова работает', async () => {
    const { fixture, host, plain } = await setup();
    host.mixed.set(true);
    await fixture.whenStable();
    expect(plain.indeterminate).toBe(true);

    plain.click();
    await fixture.whenStable();
    expect(plain.indeterminate).toBe(false);
    expect(host.mixed()).toBe(false);

    host.mixed.set(true);
    await fixture.whenStable();
    expect(plain.indeterminate).toBe(true);
  });

  it('aria-invalid только при ошибке', async () => {
    const { fixture, host, plain } = await setup();
    expect(plain.hasAttribute('aria-invalid')).toBe(false);
    host.invalid.set(true);
    await fixture.whenStable();
    expect(plain.getAttribute('aria-invalid')).toBe('true');
    host.invalid.set(false);
    await fixture.whenStable();
    expect(plain.hasAttribute('aria-invalid')).toBe(false);
  });

  it('Reactive Forms: значение, null и reset() — снят, не неопределённое; disable()', async () => {
    const { fixture, host, reactive } = await setup();
    reactive.click();
    expect(host.control.value).toBe(true);

    host.control.setValue(null);
    await fixture.whenStable();
    expect(reactive.checked).toBe(false);
    expect(reactive.indeterminate).toBe(false);

    host.control.setValue(true);
    host.control.reset();
    await fixture.whenStable();
    expect(reactive.checked).toBe(false);
    expect(reactive.indeterminate).toBe(false);

    host.control.disable();
    await fixture.whenStable();
    expect(reactive.disabled).toBe(true);
  });

  it('ошибка формы: тронут и не прошёл проверку; переживает события формы', async () => {
    const { fixture, host, reactive } = await setup();
    expect(reactive.hasAttribute('aria-invalid')).toBe(false);

    host.control.markAsTouched();
    await fixture.whenStable();
    expect(reactive.getAttribute('aria-invalid')).toBe('true');

    // Событие формы без смены проверки — ошибка остаётся.
    host.control.setValue(false);
    host.control.updateValueAndValidity();
    await fixture.whenStable();
    expect(reactive.getAttribute('aria-invalid')).toBe('true');

    host.control.setValue(true);
    await fixture.whenStable();
    expect(reactive.hasAttribute('aria-invalid')).toBe(false);
  });

  it('ngModel: начальное значение, щелчок; undefined — снят', async () => {
    const { fixture, host, model } = await setup();
    await fixture.whenStable();
    expect(model.checked).toBe(true);
    model.click();
    expect(host.model).toBe(false);

    host.model = undefined;
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(model.checked).toBe(false);
    expect(model.indeterminate).toBe(false);
  });
});

@Component({
  imports: [Checkbox, ReactiveFormsModule],
  template: `
    <form [formGroup]="group">
      <input id="named" type="checkbox" fbCheckbox formControlName="agree" />
    </form>
    <input id="swap" type="checkbox" fbCheckbox [formControl]="current()" />
  `,
})
class FormsHost {
  readonly group = new FormGroup({ agree: new FormControl(false, Validators.requiredTrue) });
  readonly a = new FormControl(false, Validators.requiredTrue);
  readonly b = new FormControl(false, Validators.requiredTrue);
  readonly current = signal(this.a);
}

describe('Checkbox: formControlName и смена контрола', () => {
  async function setup() {
    const fixture = TestBed.createComponent(FormsHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      named: el.querySelector('#named') as HTMLInputElement,
      swap: el.querySelector('#swap') as HTMLInputElement,
    };
  }

  it('formControlName: ошибка тронутого поля видна и снимается', async () => {
    const { fixture, host, named } = await setup();
    expect(named.hasAttribute('aria-invalid')).toBe(false);
    host.group.markAllAsTouched();
    await fixture.whenStable();
    expect(named.getAttribute('aria-invalid')).toBe('true');
    named.click();
    await fixture.whenStable();
    expect(named.hasAttribute('aria-invalid')).toBe(false);
  });

  it('[formControl] a → b: ошибка берётся от нового контрола', async () => {
    const { fixture, host, swap } = await setup();
    host.a.markAsTouched();
    await fixture.whenStable();
    expect(swap.getAttribute('aria-invalid')).toBe('true');

    host.current.set(host.b);
    await fixture.whenStable();
    expect(swap.hasAttribute('aria-invalid')).toBe(false);

    host.b.markAsTouched();
    await fixture.whenStable();
    expect(swap.getAttribute('aria-invalid')).toBe('true');

    // Старый контрол больше не влияет.
    host.a.setValue(true);
    host.b.setValue(true);
    await fixture.whenStable();
    expect(swap.hasAttribute('aria-invalid')).toBe(false);
    host.a.setValue(false);
    await fixture.whenStable();
    expect(swap.hasAttribute('aria-invalid')).toBe(false);
  });
});
