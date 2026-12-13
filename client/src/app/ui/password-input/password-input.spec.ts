import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { provideFbprintTheme } from '../../../theme/provide-fbprint-theme';
import { FormField } from '../form-field/form-field';
import { PasswordInput } from './password-input';

@Component({
  imports: [FormField, PasswordInput, ReactiveFormsModule],
  template: `
    <fb-form-field label="Пароль">
      <fb-password-input
        [formControl]="control"
        [autocomplete]="autocomplete()"
        [(visible)]="visible"
      />
    </fb-form-field>
  `,
})
class Host {
  readonly control = new FormControl('', [Validators.required, Validators.minLength(8)]);
  readonly autocomplete = signal<'current-password' | 'new-password'>('current-password');
  readonly visible = signal(false);
}

@Component({
  imports: [FormField, FormsModule, PasswordInput],
  template: `
    <form>
      <fb-form-field label="Пароль">
        <fb-password-input name="user-password" [(ngModel)]="password" />
      </fb-form-field>
    </form>
  `,
})
class TemplateFormHost {
  readonly password = signal('initial-password');
}

@Component({
  imports: [PasswordInput, ReactiveFormsModule],
  template: `<fb-password-input [formControl]="control" />`,
})
class BlurFormHost {
  readonly control = new FormControl('initial-password', {
    nonNullable: true,
    updateOn: 'blur',
  });
}

describe('PasswordInput', () => {
  it('сохраняет updateOn: blur и синхронизирует сброс и disabled', async () => {
    TestBed.configureTestingModule({ providers: [provideFbprintTheme()] });
    const fixture = TestBed.createComponent(BlurFormHost);
    await fixture.whenStable();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    const { control } = fixture.componentInstance;
    input.value = 'changed-password';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(control.value).toBe('initial-password');
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await fixture.whenStable();
    expect(control.value).toBe('changed-password');
    expect(control.touched).toBe(true);

    control.reset();
    control.disable();
    await fixture.whenStable();
    expect(input.value).toBe('initial-password');
    expect(input.disabled).toBe(true);
    expect(control.touched).toBe(false);
  });
  it('обменивается значением с ngModel и передаёт имя родному полю', async () => {
    TestBed.configureTestingModule({ providers: [provideFbprintTheme()] });
    const fixture = TestBed.createComponent(TemplateFormHost);
    await fixture.whenStable();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;

    expect(input.name).toBe('user-password');
    expect(input.value).toBe('initial-password');

    input.value = 'typed-password';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.password()).toBe('typed-password');

    fixture.componentInstance.password.set('updated-password');
    await fixture.whenStable();
    expect(input.value).toBe('updated-password');
  });
  async function setup() {
    TestBed.configureTestingModule({ providers: [provideFbprintTheme()] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      input: el.querySelector('fb-password-input input') as HTMLInputElement,
      toggle: el.querySelector('fb-password-input button') as HTMLButtonElement,
    };
  }

  it('пароль скрыт, кнопка «Показать пароль», aria-pressed="false" (LOGINDLG-02, 06)', async () => {
    const { input, toggle } = await setup();
    expect(input.type).toBe('password');
    expect(toggle.getAttribute('aria-label')).toBe('Показать пароль');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(input.id);
    expect(toggle.type).toBe('button');
  });

  it('нажатие показывает пароль и пишет visible; страница может снова скрыть (LOGINDLG-08)', async () => {
    const { fixture, host, input, toggle } = await setup();
    toggle.click();
    await fixture.whenStable();
    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Скрыть пароль');
    expect(host.visible()).toBe(true);
    expect(document.activeElement).toBe(input);

    host.visible.set(false);
    await fixture.whenStable();
    expect(input.type).toBe('password');
  });

  it('клик по кнопке не уходит в onContainerClick базы, клик по рамке — фокус в поле', async () => {
    const { fixture, input, toggle } = await setup();
    toggle.focus();
    const field = fixture.debugElement.query((d) => d.name === 'fb-password-input')
      .componentInstance as PasswordInput;
    field.onContainerClick(new MouseEvent('click', { bubbles: true }));
    // target не задан — это клик по рамке: фокус уходит в поле.
    expect(document.activeElement).toBe(input);

    toggle.focus();
    const event = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(event, 'target', { value: toggle });
    field.onContainerClick(event);
    expect(document.activeElement).toBe(toggle);
  });

  it('autocomplete — вход', async () => {
    const { fixture, host, input } = await setup();
    expect(input.getAttribute('autocomplete')).toBe('current-password');
    host.autocomplete.set('new-password');
    await fixture.whenStable();
    expect(input.getAttribute('autocomplete')).toBe('new-password');
  });

  it('значение и проверки — у контрола; выключенный контрол выключает кнопку', async () => {
    const { fixture, host, input, toggle } = await setup();
    input.value = 'abc';
    input.dispatchEvent(new Event('input'));
    expect(host.control.value).toBe('abc');
    expect(host.control.hasError('minlength')).toBe(true);
    expect(input.getAttribute('aria-required')).toBe('true');

    host.control.disable();
    await fixture.whenStable();
    expect(input.disabled).toBe(true);
    expect(toggle.disabled).toBe(true);
  });

  it('focus({ select: true }) выделяет введённое (LOGINDLG-03)', async () => {
    const { fixture, host, input } = await setup();
    host.control.setValue('secret-1');
    await fixture.whenStable();
    const field = fixture.debugElement.query((d) => d.name === 'fb-password-input')
      .componentInstance as PasswordInput;
    field.focus({ select: true });
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('secret-1'.length);
  });
});
