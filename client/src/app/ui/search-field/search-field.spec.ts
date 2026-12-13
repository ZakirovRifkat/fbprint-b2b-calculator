import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { FormField } from '../form-field/form-field';
import { SearchField } from './search-field';

@Component({
  imports: [SearchField, FormField, ReactiveFormsModule, FormsModule],
  template: `
    <fb-search-field
      id="reactive"
      ariaLabel="Найти"
      aria-describedby="note"
      [readonly]="ro()"
      [clearOnEscape]="clearByEscape()"
      [formControl]="query"
      (submitted)="searched.push($event)"
    />
    <fb-search-field
      id="plain"
      ariaLabel="Найти"
      [(value)]="text"
      [disabled]="off()"
      [ariaExpanded]="expanded()"
      ariaControls="list"
    />
    <fb-search-field
      id="tracked"
      ariaLabel="Найти"
      [formControl]="tracked"
      (valueChange)="changes.push($event)"
    />
    <fb-form-field label="Поиск" size="lg">
      <fb-search-field id="wrapped" size="lg" name="model" [(ngModel)]="modelText" />
    </fb-form-field>
    <fb-form-field id="errorField" label="Поиск с ошибкой" size="lg" [error]="wrapError()">
      <fb-search-field id="erred" size="lg" />
    </fb-form-field>
    <p id="note">Заметка</p>
  `,
})
class Host {
  readonly query = new FormControl('');
  readonly tracked = new FormControl('');
  readonly text = signal('');
  readonly off = signal(false);
  readonly ro = signal(false);
  readonly clearByEscape = signal(true);
  readonly expanded = signal<boolean | undefined>(undefined);
  readonly wrapError = signal('');
  readonly searched: string[] = [];
  readonly changes: string[] = [];
  modelText = 'Пункт';
}

describe('SearchField', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = (id: string) => el.querySelector(`#${id}`) as HTMLInputElement;
    const field = (id: string) => input(id).closest('fb-search-field') as HTMLElement;
    const clear = (id: string) =>
      field(id).querySelector<HTMLButtonElement>('.fb-search-field__clear');
    const type = async (id: string, value: string) => {
      input(id).value = value;
      input(id).dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const key = async (id: string, k: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        key: k,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      input(id).dispatchEvent(event);
      await fixture.whenStable();
      return event;
    };
    return { fixture, host: fixture.componentInstance, input, field, clear, type, key };
  }

  it('id и type="search" на input, лупа скрыта от диктора', async () => {
    const { input, field } = await setup();
    expect(input('reactive').type).toBe('search');
    expect(input('reactive').getAttribute('aria-label')).toBe('Найти');
    expect(field('reactive').querySelector('fb-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('id и aria-describedby со страницы — только на input, не на хосте', async () => {
    const { input, field } = await setup();
    expect(field('reactive').hasAttribute('id')).toBe(false);
    expect(field('reactive').hasAttribute('aria-describedby')).toBe(false);
    expect(input('reactive').getAttribute('aria-describedby')).toBe('note');
  });

  it('ввод пишет значение в FormControl, запись в контрол — в поле', async () => {
    const { fixture, host, input, type } = await setup();
    await type('reactive', 'борщ');
    expect(host.query.value).toBe('борщ');
    host.query.setValue('10165');
    await fixture.whenStable();
    expect(input('reactive').value).toBe('10165');
  });

  it('значение от формы не шлёт valueChange, ввод человеком — шлёт', async () => {
    const { fixture, host, input, type, clear } = await setup();
    host.tracked.setValue('Пункт');
    await fixture.whenStable();
    expect(input('tracked').value).toBe('Пункт');
    expect(host.changes).toEqual([]);

    await type('tracked', 'Пункт 1');
    expect(host.changes).toEqual(['Пункт 1']);
    host.tracked.reset();
    await fixture.whenStable();
    expect(input('tracked').value).toBe('');
    expect(host.changes).toEqual(['Пункт 1']);

    // Очистка после значения от формы: поле очищается, хотя model уже совпадала.
    host.tracked.setValue('Пункт 1');
    await fixture.whenStable();
    clear('tracked')?.click();
    await fixture.whenStable();
    expect(input('tracked').value).toBe('');
    expect(host.tracked.value).toBe('');
  });

  it('кнопка очистки видна только с текстом и очищает поле', async () => {
    const { host, clear, type, fixture } = await setup();
    expect(clear('reactive')).toBeNull();
    await type('reactive', 'борщ');
    const button = clear('reactive');
    expect(button?.getAttribute('aria-label')).toBe('Очистить поиск');
    expect(button?.tabIndex).toBe(-1);
    button?.click();
    await fixture.whenStable();
    expect(host.query.value).toBe('');
    expect(clear('reactive')).toBeNull();
  });

  it('Esc очищает непустое поле и не всплывает; в пустом — всплывает', async () => {
    const { host, type, key } = await setup();
    await type('reactive', 'борщ');
    const first = await key('reactive', 'Escape');
    expect(host.query.value).toBe('');
    expect(first.defaultPrevented).toBe(true);
    const second = await key('reactive', 'Escape');
    expect(second.defaultPrevented).toBe(false);
  });

  it('при clearOnEscape=false браузер не очищает поиск, Esc всплывает, кнопка доступна по Tab', async () => {
    const { fixture, host, field, key, type, clear } = await setup();
    host.clearByEscape.set(false);
    await fixture.whenStable();
    await type('reactive', 'Пункт');
    const onEscape = vi.fn();
    field('reactive').addEventListener('keydown', onEscape);

    const event = await key('reactive', 'Escape');

    expect(event.defaultPrevented).toBe(true);
    expect(onEscape).toHaveBeenCalledWith(event);
    expect(host.query.value).toBe('Пункт');
    expect(clear('reactive')?.tabIndex).toBe(0);
  });

  it('Esc не чистит поле только для чтения и выключенное', async () => {
    const { fixture, host, input, key } = await setup();
    host.query.setValue('борщ');
    host.ro.set(true);
    await fixture.whenStable();
    const event = await key('reactive', 'Escape');
    expect(event.defaultPrevented).toBe(false);
    expect(host.query.value).toBe('борщ');
    expect(input('reactive').hasAttribute('aria-keyshortcuts')).toBe(false);

    host.text.set('Пункт');
    host.off.set(true);
    await fixture.whenStable();
    await key('plain', 'Escape');
    expect(host.text()).toBe('Пункт');
  });

  it('aria-keyshortcuts="Escape" — только когда Esc очистит поле', async () => {
    const { input, type } = await setup();
    expect(input('reactive').hasAttribute('aria-keyshortcuts')).toBe(false);
    await type('reactive', 'борщ');
    expect(input('reactive').getAttribute('aria-keyshortcuts')).toBe('Escape');
  });

  it('Enter — выход submitted с текущим текстом, без отправки формы', async () => {
    const { host, type, key } = await setup();
    await type('reactive', 'борщ');
    const event = await key('reactive', 'Enter');
    expect(host.searched).toEqual(['борщ']);
    expect(event.defaultPrevented).toBe(true);
  });

  it('Enter и Esc во время ввода через IME пропускаются', async () => {
    const { host, type, key } = await setup();
    await type('reactive', 'борщ');
    await key('reactive', 'Enter', { isComposing: true });
    await key('reactive', 'Escape', { isComposing: true });
    expect(host.searched).toEqual([]);
    expect(host.query.value).toBe('борщ');
  });

  it('[(value)] без формы: ввод и запись снаружи', async () => {
    const { fixture, host, input, type } = await setup();
    await type('plain', 'Пункт 1');
    expect(host.text()).toBe('Пункт 1');
    host.text.set('Пункт 2');
    await fixture.whenStable();
    expect(input('plain').value).toBe('Пункт 2');
  });

  it('выключено: input выключен, кнопки очистки нет', async () => {
    const { fixture, host, input, clear } = await setup();
    host.text.set('Пункт');
    host.off.set(true);
    await fixture.whenStable();
    expect(input('plain').disabled).toBe(true);
    expect(clear('plain')).toBeNull();
  });

  it('выключенный FormControl выключает поле', async () => {
    const { fixture, host, input } = await setup();
    host.query.disable();
    await fixture.whenStable();
    expect(input('reactive').disabled).toBe(true);
  });

  it('уход из поля помечает контрол тронутым', async () => {
    const { fixture, host, input } = await setup();
    input('reactive').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await fixture.whenStable();
    expect(host.query.touched).toBe(true);
  });

  it('комбобокс: role и aria-expanded только когда ariaExpanded задан', async () => {
    const { fixture, host, input } = await setup();
    expect(input('plain').hasAttribute('role')).toBe(false);
    expect(input('plain').hasAttribute('aria-expanded')).toBe(false);
    expect(input('plain').getAttribute('aria-controls')).toBe('list');
    host.expanded.set(false);
    await fixture.whenStable();
    expect(input('plain').getAttribute('role')).toBe('combobox');
    expect(input('plain').getAttribute('aria-expanded')).toBe('false');
    expect(input('plain').getAttribute('aria-autocomplete')).toBe('list');
    host.expanded.set(true);
    await fixture.whenStable();
    expect(input('plain').getAttribute('aria-expanded')).toBe('true');
  });

  it('в fb-form-field: подпись связана с input, своя рамка не рисуется, ngModel работает', async () => {
    const { fixture, input, field } = await setup();
    await fixture.whenStable();
    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;
    expect(label.htmlFor).toBe('wrapped');
    expect(field('wrapped').classList).toContain('fb-search-field--in-field');
    expect(field('reactive').classList).not.toContain('fb-search-field--in-field');
    expect(input('wrapped').value).toBe('Пункт');
  });

  it('в fb-form-field с ошибкой и в фокусе свои классы ошибки и фокуса не ставятся', async () => {
    const { fixture, host, input, field } = await setup();
    host.wrapError.set('Ошибка');
    await fixture.whenStable();
    input('erred').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await fixture.whenStable();
    const wrapper = fixture.nativeElement.querySelector('#errorField') as HTMLElement;
    expect(wrapper.classList).toContain('fb-form-field--invalid');
    expect(wrapper.classList).toContain('fb-form-field--focused');
    expect(field('erred').classList).not.toContain('fb-search-field--invalid');
    expect(field('erred').classList).not.toContain('fb-search-field--focused');
  });
});
