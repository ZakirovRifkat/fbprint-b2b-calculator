import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { FormField } from '../form-field/form-field';
import { Textarea } from './textarea';

@Component({
  imports: [FormField, Textarea, ReactiveFormsModule],
  template: `
    <fb-form-field label="Наименование">
      <textarea fbTextarea [formControl]="control" maxlength="20" counter></textarea>
    </fb-form-field>
  `,
})
class Host {
  readonly control = new FormControl('Этикетка');
}

@Component({
  imports: [FormField, Textarea],
  template: `
    <fb-form-field label="Без контрола" [error]="error()">
      <textarea
        fbTextarea
        [value]="value()"
        [readonly]="readonly()"
        maxlength="20"
        counter
      ></textarea>
    </fb-form-field>
  `,
})
class PlainHost {
  readonly value = signal('Ярлык');
  readonly readonly = signal(false);
  readonly error = signal('');
}

describe('Textarea', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      textarea: el.querySelector('textarea') as HTMLTextAreaElement,
      counter: () => el.querySelector('.fb-form-field__counter')?.textContent?.trim(),
    };
  }

  it('три строки по умолчанию и maxlength на элементе', async () => {
    const { textarea } = await setup();
    expect(textarea.rows).toBe(3);
    expect(textarea.maxLength).toBe(20);
  });

  it('счётчик следит за вводом и за setValue', async () => {
    const { fixture, host, textarea, counter } = await setup();
    expect(counter()).toBe('8 / 20');

    textarea.value = 'Ярлык';
    textarea.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(counter()).toBe('5 / 20');

    host.control.setValue('');
    await fixture.whenStable();
    expect(counter()).toBe('0 / 20');
  });
});

describe('Textarea без контрола', () => {
  async function setup() {
    const fixture = TestBed.createComponent(PlainHost);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      field: el.querySelector('fb-form-field') as HTMLElement,
      textarea: el.querySelector('textarea') as HTMLTextAreaElement,
      counter: () => el.querySelector('.fb-form-field__counter')?.textContent?.trim(),
    };
  }

  it('счётчик следит за программной сменой [value]', async () => {
    const { fixture, host, textarea, counter } = await setup();
    expect(textarea.value).toBe('Ярлык');
    expect(counter()).toBe('5 / 20');
    host.value.set('Этикетка');
    await fixture.whenStable();
    expect(counter()).toBe('8 / 20');
  });

  it('только чтение: readonly у элемента и класс обёртки', async () => {
    const { fixture, host, textarea, field } = await setup();
    host.readonly.set(true);
    await fixture.whenStable();
    expect(textarea.readOnly).toBe(true);
    expect(field.classList).toContain('fb-form-field--readonly');
  });

  it('ошибка строкой: aria-invalid и описание', async () => {
    const { fixture, host, textarea } = await setup();
    host.error.set('Слишком коротко');
    await fixture.whenStable();
    expect(textarea.getAttribute('aria-invalid')).toBe('true');
    expect(textarea.getAttribute('aria-describedby')).toMatch(/-error$/);
  });
});
