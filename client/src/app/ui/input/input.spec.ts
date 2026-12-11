import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Input } from './input';

@Component({
  imports: [Input, ReactiveFormsModule, FormsModule],
  template: `
    <input fbInput id="reactive" [formControl]="control()" />
    <input fbInput id="plain" [disabled]="disabled()" [readonly]="readonly()" required />
    <input fbInput id="model" name="model" [(ngModel)]="text" required />
  `,
})
class Host {
  readonly first = new FormControl('', { validators: Validators.required });
  readonly second = new FormControl('Пункт');
  readonly control = signal(this.first);
  readonly disabled = signal(false);
  readonly readonly = signal(false);
  text = 'Пункт';
}

describe('Input', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector(`#${id}`) as HTMLInputElement;
    return { fixture, host: fixture.componentInstance, get };
  }

  it('обязательность из Validators.required — aria-required, без родного required', async () => {
    const { get } = await setup();
    expect(get('reactive').getAttribute('aria-required')).toBe('true');
    expect(get('reactive').required).toBe(false);
  });

  it('aria-invalid только у тронутого невалидного контрола: нет атрибута или "true"', async () => {
    const { fixture, host, get } = await setup();
    expect(get('reactive').hasAttribute('aria-invalid')).toBe(false);
    get('reactive').dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(host.first.touched).toBe(true);
    expect(get('reactive').getAttribute('aria-invalid')).toBe('true');
  });

  it('смена [formControl]: состояние берётся у нового контрола', async () => {
    const { fixture, host, get } = await setup();
    host.first.markAsTouched();
    await fixture.whenStable();
    expect(get('reactive').getAttribute('aria-invalid')).toBe('true');

    host.control.set(host.second);
    await fixture.whenStable();
    expect(get('reactive').hasAttribute('aria-invalid')).toBe(false);
    expect(get('reactive').hasAttribute('aria-required')).toBe(false);

    host.second.setValidators(Validators.maxLength(2));
    host.second.updateValueAndValidity();
    host.second.markAsTouched();
    await fixture.whenStable();
    expect(get('reactive').getAttribute('aria-invalid')).toBe('true');
  });

  it('ngModel: touched и invalid дают aria-invalid', async () => {
    const { fixture, host, get } = await setup();
    host.text = '';
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    const input = get('model');
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.required).toBe(true);
  });

  it('disabled и readonly из входов', async () => {
    const { fixture, host, get } = await setup();
    host.disabled.set(true);
    host.readonly.set(true);
    await fixture.whenStable();
    expect(get('plain').disabled).toBe(true);
    expect(get('plain').readOnly).toBe(true);
    expect(get('plain').required).toBe(true);
  });

  it('выключенный контрол выключает поле', async () => {
    const { fixture, host, get } = await setup();
    host.first.disable();
    await fixture.whenStable();
    expect(get('reactive').disabled).toBe(true);
  });

  it('работает с ngModel', async () => {
    const { get } = await setup();
    expect(get('model').value).toBe('Пункт');
  });
});
