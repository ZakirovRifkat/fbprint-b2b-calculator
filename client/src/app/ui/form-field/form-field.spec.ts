import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Input } from '../input/input';
import { FB_FIELD_CONTROL } from './field-control';
import { FormField } from './form-field';
import { TaigaFieldControl } from './taiga-field-control';
import {
  DEFAULT_ERROR_MESSAGES,
  FALLBACK_ERROR_MESSAGE,
  resolveErrorMessage,
} from './form-field-errors';

@Component({
  imports: [FormField, Input, ReactiveFormsModule],
  template: `
    <fb-form-field
      label="Название"
      [hint]="hint()"
      [required]="required()"
      [errorMessages]="{ required: 'Укажите название' }"
    >
      <input fbInput [formControl]="control" [readonly]="readonly()" aria-describedby="foreign" />
    </fb-form-field>
  `,
})
class WithControl {
  readonly hint = signal('Как на этикетке');
  readonly required = signal<boolean | undefined>(undefined);
  readonly readonly = signal(false);
  readonly control = new FormControl('', { validators: Validators.required });
}

@Component({
  imports: [FormField, Input],
  template: `
    <fb-form-field label="Имя" [error]="error()">
      @if (showFirst()) {
        <input fbInput id="first" />
      }
      <input fbInput id="second" [disabled]="disabled()" />
      <button type="button" disabled>Кнопка</button>
    </fb-form-field>
    <fb-form-field>
      <input fbInput id="bare" aria-label="Поиск" />
    </fb-form-field>
  `,
})
class WithoutControl {
  readonly error = signal<string | null>(null);
  readonly showFirst = signal(false);
  readonly disabled = signal(false);
}

async function render<T>(type: new () => T) {
  const fixture = TestBed.createComponent(type);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const q = <E extends Element>(selector: string) => el.querySelector(selector) as E;
  return { fixture, host: fixture.componentInstance, el, q };
}

describe('FormField с контролом', () => {
  async function setup() {
    const r = await render(WithControl);
    return {
      ...r,
      field: r.q<HTMLElement>('fb-form-field'),
      label: r.q<HTMLLabelElement>('label'),
      input: r.q<HTMLInputElement>('input'),
      error: r.q<HTMLElement>('.fb-form-field__error'),
    };
  }

  it('подпись связана с полем через for/id', async () => {
    const { label, input } = await setup();
    expect(input.id).toMatch(/^fb-field-/);
    expect(label.htmlFor).toBe(input.id);
  });

  it('звёздочка вплотную к подписи, скрыта от диктора; aria-required у поля', async () => {
    const { label, input } = await setup();
    expect(label.textContent).toBe('Название*');
    expect(label.querySelector('.fb-form-field__required')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(input.getAttribute('aria-required')).toBe('true');
  });

  it('required=false убирает звёздочку и aria-required, родной required не ставит', async () => {
    const { fixture, host, label, input } = await setup();
    host.required.set(false);
    await fixture.whenStable();
    expect(label.textContent).toBe('Название');
    expect(input.required).toBe(false);
    expect(input.hasAttribute('aria-required')).toBe(false);
  });

  it('у поля только для чтения нет звёздочки, на обёртке класс readonly', async () => {
    const { fixture, host, label, field, input } = await setup();
    host.readonly.set(true);
    await fixture.whenStable();
    expect(input.readOnly).toBe(true);
    expect(label.textContent).toBe('Название');
    expect(field.classList).toContain('fb-form-field--readonly');
  });

  it('подсказка в aria-describedby, чужой id сохраняется; пустая подсказка снимается', async () => {
    const { fixture, host, input, q } = await setup();
    const hintId = q<HTMLElement>('.fb-form-field__hint').id;
    expect(input.getAttribute('aria-describedby')).toBe(`foreign ${hintId}`);
    host.hint.set('');
    await fixture.whenStable();
    expect(input.getAttribute('aria-describedby')).toBe('foreign');
  });

  it('ошибка видна только после touched и пропадает после исправления', async () => {
    const { fixture, host, input, error, field } = await setup();
    expect(error.textContent?.trim()).toBe('');
    expect(input.hasAttribute('aria-invalid')).toBe(false);

    host.control.markAsTouched();
    await fixture.whenStable();
    expect(error.textContent?.trim()).toBe('Укажите название');
    expect(error.getAttribute('aria-live')).toBe('polite');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain(error.id);
    expect(field.classList).toContain('fb-form-field--invalid');

    host.control.setValue('Этикетка');
    await fixture.whenStable();
    expect(error.textContent?.trim()).toBe('');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.getAttribute('aria-describedby')).not.toContain(error.id);
  });

  it('ошибка сервера через setErrors({ server }) показывается как текст', async () => {
    const { fixture, host, input, error } = await setup();
    host.control.setValue('Этикетка');
    host.control.setErrors({ server: 'Такое название уже есть' });
    host.control.markAsTouched();
    await fixture.whenStable();
    expect(error.textContent?.trim()).toBe('Такое название уже есть');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('выключенный контрол выключает поле и бледнит обёртку, фокус сбрасывается', async () => {
    const { fixture, host, input, field } = await setup();
    input.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    expect(field.classList).toContain('fb-form-field--focused');
    host.control.disable();
    await fixture.whenStable();
    expect(input.disabled).toBe(true);
    expect(field.classList).toContain('fb-form-field--disabled');
    expect(field.classList).not.toContain('fb-form-field--focused');
  });
});

describe('FormField без контрола', () => {
  it('строка error ставит aria-invalid и класс ошибки', async () => {
    const { fixture, host, q } = await render(WithoutControl);
    host.error.set('Имя занято');
    await fixture.whenStable();
    const input = q<HTMLInputElement>('#second');
    expect(q<HTMLElement>('.fb-form-field__error').textContent?.trim()).toBe('Имя занято');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(q<HTMLElement>('fb-form-field').classList).toContain('fb-form-field--invalid');
  });

  it('поле без видимой подписи: подписи нет, имя из aria-label', async () => {
    const { el, q } = await render(WithoutControl);
    const bare = el.querySelectorAll('fb-form-field')[1];
    expect(bare.querySelector('label')).toBeNull();
    expect(q<HTMLInputElement>('#bare').getAttribute('aria-label')).toBe('Поиск');
  });

  it('смена поля в слоте: подпись переходит на новое, прежнее очищено', async () => {
    const { fixture, host, q } = await render(WithoutControl);
    host.error.set('Имя занято');
    await fixture.whenStable();
    const second = q<HTMLInputElement>('#second');
    expect(q<HTMLLabelElement>('label').htmlFor).toBe('second');
    expect(second.getAttribute('aria-invalid')).toBe('true');

    host.showFirst.set(true);
    await fixture.whenStable();
    const first = q<HTMLInputElement>('#first');
    expect(q<HTMLLabelElement>('label').htmlFor).toBe('first');
    expect(first.getAttribute('aria-invalid')).toBe('true');
    expect(second.hasAttribute('aria-invalid')).toBe(false);
    expect(second.hasAttribute('aria-describedby')).toBe(false);
  });

  it('выключенная кнопка внутри рамки не делает поле выключенным', async () => {
    const { fixture, host, q } = await render(WithoutControl);
    const field = q<HTMLElement>('fb-form-field');
    expect(field.classList).not.toContain('fb-form-field--disabled');
    host.disabled.set(true);
    await fixture.whenStable();
    expect(field.classList).toContain('fb-form-field--disabled');
    expect(q<HTMLInputElement>('#second').disabled).toBe(true);
  });
});

/** Поле на базе TaigaFieldControl, но с простым input: проверяем логику базы без Taiga. */
@Component({
  selector: 'fb-spec-taiga-like',
  imports: [ReactiveFormsModule],
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: TaigaLike }],
  template: `<input [formControl]="innerControl" [id]="id()" />`,
})
class TaigaLike extends TaigaFieldControl {
  get inner(): FormControl {
    return this.innerControl;
  }
}

@Component({
  imports: [FormField, TaigaLike, ReactiveFormsModule],
  template: `
    <fb-form-field label="Без контрола" [error]="error()">
      <fb-spec-taiga-like [disabled]="disabled()" />
    </fb-form-field>
    <fb-form-field label="С контролом">
      <fb-spec-taiga-like [formControl]="control" />
    </fb-form-field>
  `,
})
class TaigaHost {
  readonly error = signal('');
  readonly disabled = signal(false);
  readonly control = new FormControl('Пункт');
}

describe('TaigaFieldControl', () => {
  it('строка error переводит запасной контрол в ошибку и touched', async () => {
    const { fixture, host, el } = await render(TaigaHost);
    const field = fixture.debugElement.queryAll((d) => d.componentInstance instanceof TaigaLike)[0]
      .componentInstance as TaigaLike;
    expect(field.inner.invalid).toBe(false);

    host.error.set('Значение не подходит');
    await fixture.whenStable();
    expect(field.inner.errors).toEqual({ external: true });
    expect(field.inner.touched).toBe(true);
    expect(field.invalid()).toBe(true);
    expect(el.querySelector('label')?.htmlFor).toBe(field.id());

    host.error.set('');
    await fixture.whenStable();
    expect(field.inner.valid).toBe(true);
  });

  it('вход disabled выключает запасной контрол', async () => {
    const { fixture, host, el } = await render(TaigaHost);
    host.disabled.set(true);
    await fixture.whenStable();
    expect((el.querySelector('fb-spec-taiga-like input') as HTMLInputElement).disabled).toBe(true);
    expect(el.querySelector('fb-form-field')?.classList).toContain('fb-form-field--disabled');
  });

  it('с контролом внутренний input привязан к тому же контролу', async () => {
    const { fixture, host, el } = await render(TaigaHost);
    const inputs = el.querySelectorAll<HTMLInputElement>('fb-spec-taiga-like input');
    expect(inputs[1].value).toBe('Пункт');
    host.control.setValue('Пункт 2');
    await fixture.whenStable();
    expect(inputs[1].value).toBe('Пункт 2');
  });
});

describe('resolveErrorMessage', () => {
  it('нет ошибок — null', () => {
    expect(resolveErrorMessage(null)).toBeNull();
    expect(resolveErrorMessage({})).toBeNull();
  });

  it('свой текст важнее общего', () => {
    expect(resolveErrorMessage({ required: true }, { required: 'Укажите имя' })).toBe(
      'Укажите имя',
    );
    expect(resolveErrorMessage({ required: true })).toBe(DEFAULT_ERROR_MESSAGES['required']);
  });

  it('число из значения ошибки; без числа — текст без пустого места', () => {
    expect(resolveErrorMessage({ maxlength: { requiredLength: 30, actualLength: 31 } })).toBe(
      'Не больше 30 символов',
    );
    expect(resolveErrorMessage({ maxlength: true })).toBe('Слишком длинно');
  });

  it('строка из ошибки — это текст (ошибка сервера)', () => {
    expect(resolveErrorMessage({ server: 'Без пробелов' })).toBe('Без пробелов');
  });

  it('неизвестная ошибка — общий текст', () => {
    expect(resolveErrorMessage({ custom: true })).toBe(FALLBACK_ERROR_MESSAGE);
  });
});
