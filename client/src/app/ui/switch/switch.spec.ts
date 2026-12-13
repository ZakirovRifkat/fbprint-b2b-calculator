import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Switch } from './switch';

@Component({
  imports: [Switch, ReactiveFormsModule, FormsModule],
  template: `
    <input id="plain" type="checkbox" fbSwitch [disabled]="disabled()" [invalid]="invalid()" />
    <input id="reactive" type="checkbox" fbSwitch [formControl]="control" />
    <input id="model" type="checkbox" fbSwitch [(ngModel)]="model" />
  `,
})
class Host {
  readonly disabled = signal(false);
  readonly invalid = signal(false);
  readonly control = new FormControl<boolean | null>(false, Validators.requiredTrue);
  model = true;
}

describe('Switch', () => {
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

  it('role="switch", без aria-checked и aria-invalid', async () => {
    const { plain } = await setup();
    expect(plain.getAttribute('role')).toBe('switch');
    expect(plain.classList).toContain('fb-switch');
    expect(plain.hasAttribute('aria-checked')).toBe(false);
    expect(plain.hasAttribute('aria-invalid')).toBe(false);
  });

  it('без формы переключается; родной disabled выключает; invalid — aria-invalid', async () => {
    const { fixture, host, plain } = await setup();
    plain.click();
    expect(plain.checked).toBe(true);
    host.disabled.set(true);
    host.invalid.set(true);
    await fixture.whenStable();
    expect(plain.disabled).toBe(true);
    expect(plain.getAttribute('aria-invalid')).toBe('true');
  });

  it('Reactive Forms: значение, null — выключен, disable()', async () => {
    const { fixture, host, reactive } = await setup();
    reactive.click();
    expect(host.control.value).toBe(true);
    host.control.setValue(null);
    await fixture.whenStable();
    expect(reactive.checked).toBe(false);
    expect(reactive.indeterminate).toBe(false);
    host.control.disable();
    await fixture.whenStable();
    expect(reactive.disabled).toBe(true);
  });

  it('ошибка формы: тронут и не прошёл проверку', async () => {
    const { fixture, host, reactive } = await setup();
    host.control.markAsTouched();
    await fixture.whenStable();
    expect(reactive.getAttribute('aria-invalid')).toBe('true');
    host.control.setValue(true);
    await fixture.whenStable();
    expect(reactive.hasAttribute('aria-invalid')).toBe(false);
  });

  it('ngModel: начальное значение и щелчок', async () => {
    const { fixture, host, model } = await setup();
    await fixture.whenStable();
    expect(model.checked).toBe(true);
    model.click();
    expect(host.model).toBe(false);
  });
});

@Component({
  imports: [Switch, ReactiveFormsModule],
  template: `
    <form [formGroup]="group">
      <input id="named" type="checkbox" fbSwitch formControlName="on" />
    </form>
    <input id="swap" type="checkbox" fbSwitch [formControl]="current()" />
  `,
})
class FormsHost {
  readonly group = new FormGroup({ on: new FormControl(false, Validators.requiredTrue) });
  readonly a = new FormControl(false, Validators.requiredTrue);
  readonly b = new FormControl(true, Validators.requiredTrue);
  readonly current = signal(this.a);
}

describe('Switch: formControlName и смена контрола', () => {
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

  it('formControlName: ошибка тронутого поля видна', async () => {
    const { fixture, host, named } = await setup();
    host.group.markAllAsTouched();
    await fixture.whenStable();
    expect(named.getAttribute('aria-invalid')).toBe('true');
  });

  it('[formControl] a → b: значение и ошибка от нового контрола', async () => {
    const { fixture, host, swap } = await setup();
    host.a.markAsTouched();
    await fixture.whenStable();
    expect(swap.getAttribute('aria-invalid')).toBe('true');
    host.current.set(host.b);
    await fixture.whenStable();
    expect(swap.checked).toBe(true);
    expect(swap.hasAttribute('aria-invalid')).toBe(false);
  });
});
