import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { FormField } from '../form-field/form-field';
import { FileDrop, FileDropVariant, FileRejection, fileProblem, matchesAccept } from './file-drop';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function file(name: string, content = 'x', type = ''): File {
  return new File(content ? [content] : [], name, { type });
}

/** В jsdom нет DataTransfer и DragEvent: событие с подставным dataTransfer. */
function dragEvent(
  type: string,
  files: File[],
  types = ['Files'],
  relatedTarget: EventTarget | null = null,
): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { types, files, dropEffect: 'none' } });
  Object.defineProperty(ev, 'relatedTarget', { value: relatedTarget });
  return ev;
}

/** Подставить выбранные файлы в поле и отправить change, как после системного окна. */
function setFiles(input: HTMLInputElement, files: File[]): void {
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
}

@Component({
  imports: [FileDrop],
  template: `
    <fb-file-drop
      [variant]="variant()"
      [accept]="accept()"
      [multiple]="multiple()"
      [disabled]="disabled()"
      [loading]="loading()"
      [label]="label()"
      ariaLabelledby="outer-label"
      (filesSelected)="selected.push($event)"
      (filesRejected)="rejected.push($event)"
    />
  `,
})
class Host {
  readonly variant = signal<FileDropVariant>('large');
  readonly accept = signal('.xlsx');
  readonly multiple = signal(false);
  readonly disabled = signal(false);
  readonly loading = signal(false);
  readonly label = signal('Заголовок');
  readonly selected: File[][] = [];
  readonly rejected: FileRejection[][] = [];
}

@Component({
  imports: [FileDrop, ReactiveFormsModule],
  template: `<fb-file-drop [formControl]="control" accept=".pdf" />`,
})
class FormHost {
  readonly control = new FormControl<File[] | null>(null);
}

@Component({
  imports: [FileDrop, FormField, ReactiveFormsModule],
  template: `
    <fb-form-field
      label="Документ"
      hint="PDF до 10 МБ"
      [errorMessages]="{ required: 'Выберите файл' }"
    >
      <fb-file-drop variant="compact" accept=".pdf" [formControl]="control" />
    </fb-form-field>
  `,
})
class FieldHost {
  readonly control = new FormControl<File[] | null>(null, Validators.required);
}

describe('matchesAccept / fileProblem', () => {
  it('расширение без учёта регистра, тип и группа типов', () => {
    expect(matchesAccept(file('A.XLSX'), '.xlsx')).toBe(true);
    expect(matchesAccept(file('a.csv'), '.xlsx')).toBe(false);
    expect(matchesAccept(file('a', 'x', XLSX), `.xlsx,${XLSX}`)).toBe(true);
    expect(matchesAccept(file('p.png', 'x', 'image/png'), 'image/*')).toBe(true);
    expect(matchesAccept(file('p.pdf', 'x', 'application/pdf'), 'image/*')).toBe(false);
    expect(matchesAccept(file('any.bin'), '')).toBe(true);
  });

  it('пробелы вокруг запятых и MIME в верхнем регистре', () => {
    expect(matchesAccept(file('a.pdf'), ' .png ,  .pdf ')).toBe(true);
    expect(matchesAccept(file('a', 'x', 'application/pdf'), 'APPLICATION/PDF')).toBe(true);
  });

  it('файл без расширения и без типа не проходит; image/* без типа не проходит', () => {
    expect(matchesAccept(file('README'), '.pdf,application/pdf')).toBe(false);
    expect(matchesAccept(file('photo'), 'image/*')).toBe(false);
  });

  it('неверные пункты пропускаются, как в браузере', () => {
    expect(matchesAccept(file('a.pdf'), 'pdf, .pdf')).toBe(true);
    expect(matchesAccept(file('a.png'), 'pdf, .pdf')).toBe(false);
    // Только неверные пункты — подходит любой файл.
    expect(matchesAccept(file('a.png'), 'pdf, ., foo')).toBe(true);
  });

  it('сначала пустой файл, потом тип', () => {
    expect(fileProblem(file('a.csv', ''), '.xlsx')).toBe('empty');
    expect(fileProblem(file('a.csv'), '.xlsx')).toBe('type');
    expect(fileProblem(file('a.xlsx'), '.xlsx')).toBeNull();
  });
});

describe('FileDrop', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const zone = root.querySelector('fb-file-drop') as HTMLElement;
    const input = zone.querySelector('input[type="file"]') as HTMLInputElement;
    const button = () => zone.querySelector('button') as HTMLButtonElement;
    const choose = async (...files: File[]) => {
      setFiles(input, files);
      await fixture.whenStable();
    };
    const drag = async (
      type: string,
      files: File[],
      target: Element = zone,
      related: EventTarget | null = null,
    ) => {
      const ev = dragEvent(type, files, ['Files'], related);
      target.dispatchEvent(ev);
      await fixture.whenStable();
      return ev;
    };
    return { fixture, host: fixture.componentInstance, zone, input, button, choose, drag };
  }

  it('зона — группа с именем, не кнопка; поле файла скрыто от диктора и Tab', () => {
    const { zone, input, button } = setup();
    expect(zone.getAttribute('role')).toBe('group');
    expect(zone.getAttribute('aria-label')).toBe('Заголовок');
    expect(input.hidden).toBe(true);
    expect(input.getAttribute('aria-hidden')).toBe('true');
    expect(input.getAttribute('tabindex')).toBe('-1');
    expect(input.accept).toBe('.xlsx');
    expect(button().getAttribute('aria-labelledby')).toBe('outer-label');
    expect(button().textContent?.trim()).toBe('Выбрать файл');
  });

  it('без подписи имя группы — подсказка, описание кнопки не указывает на пустой абзац', async () => {
    const { fixture, host, zone, button } = setup();
    host.label.set('');
    await fixture.whenStable();
    expect(zone.getAttribute('aria-label')).toBe('Перетащите файл сюда');
    expect(button().hasAttribute('aria-describedby')).toBe(false);
  });

  it('принятый файл уходит в filesSelected, зона «выбран», поле очищено, кнопка та же', async () => {
    const { host, zone, input, button, choose } = setup();
    const before = button();
    const f = file('Файл.xlsx');
    await choose(f);
    expect(host.selected).toEqual([[f]]);
    expect(input.value).toBe('');
    expect(zone.classList).toContain('fb-file-drop--chosen');
    expect(zone.textContent).toContain('Файл.xlsx');
    expect(button()).toBe(before);
    expect(button().textContent?.trim()).toBe('Выбрать другой файл');
  });

  it('чужой тип и пустой файл — ошибка в зоне и filesRejected', async () => {
    const { host, zone, choose } = setup();
    const csv = file('a.csv');
    await choose(csv);
    expect(host.selected).toEqual([]);
    expect(host.rejected).toEqual([[{ file: csv, reason: 'type' }]]);
    expect(zone.querySelector('[role="alert"]')?.textContent).toContain(
      'Этот тип файла не подходит',
    );

    await choose(file('b.xlsx', ''));
    expect(host.rejected[1][0].reason).toBe('empty');
    expect(zone.querySelector('[role="alert"]')?.textContent).toContain('Файл пустой');

    await choose(file('c.xlsx'));
    expect(zone.querySelector('[role="alert"]')).toBeNull();
  });

  it('повтор той же ошибки создаёт абзац заново', async () => {
    const { zone, choose } = setup();
    await choose(file('a.csv'));
    const first = zone.querySelector('[role="alert"]');
    await choose(file('a.csv'));
    const second = zone.querySelector('[role="alert"]');
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  });

  it('отказ после выбранного файла: ошибка побеждает, имя прежнего файла не видно', async () => {
    const { zone, button, choose } = setup();
    await choose(file('прежний.xlsx'));
    await choose(file('чужой.csv'));
    expect(zone.classList).toContain('fb-file-drop--error');
    expect(zone.classList).not.toContain('fb-file-drop--chosen');
    expect(zone.textContent).not.toContain('прежний.xlsx');
    expect(zone.textContent).not.toContain('Файл выбран');
    expect(button().textContent?.trim()).toBe('Выбрать другой файл');
  });

  it('без multiple из нескольких брошенных берётся первый', async () => {
    const { host, drag } = setup();
    const a = file('a.xlsx');
    await drag('drop', [a, file('b.xlsx')]);
    expect(host.selected).toEqual([[a]]);
  });

  it('с multiple принимаются все подходящие', async () => {
    const { fixture, host, drag } = setup();
    host.multiple.set(true);
    await fixture.whenStable();
    const a = file('a.xlsx');
    const b = file('b.xlsx');
    await drag('drop', [a, file('c.txt'), b]);
    expect(host.selected).toEqual([[a, b]]);
    expect(host.rejected[0].map((r) => r.file.name)).toEqual(['c.txt']);
  });

  it('подсветка не мигает на вложенных элементах и снимается при уходе из зоны', async () => {
    const { zone, drag } = setup();
    const f = [file('a.xlsx')];
    const inner = zone.querySelector('p') as HTMLElement;
    const enter = await drag('dragenter', f);
    expect(enter.defaultPrevented).toBe(true);
    expect(zone.classList).toContain('fb-file-drop--over');
    await drag('dragenter', f, inner);
    await drag('dragleave', f, zone, inner);
    expect(zone.classList).toContain('fb-file-drop--over');
    await drag('dragleave', f, inner, document.body);
    expect(zone.classList).not.toContain('fb-file-drop--over');
  });

  it('Esc во время перетаскивания над вложенным элементом сбрасывает подсветку', async () => {
    const { zone, drag } = setup();
    const f = [file('a.xlsx')];
    const inner = zone.querySelector('p') as HTMLElement;
    await drag('dragenter', f);
    await drag('dragenter', f, inner);
    // По Esc браузер шлёт dragleave без relatedTarget.
    await drag('dragleave', f, inner, null);
    expect(zone.classList).not.toContain('fb-file-drop--over');
    // Следующее перетаскивание подсвечивает с нуля и снимается одним уходом.
    await drag('dragenter', f);
    expect(zone.classList).toContain('fb-file-drop--over');
    await drag('dragleave', f, zone, document.body);
    expect(zone.classList).not.toContain('fb-file-drop--over');
  });

  it('перетаскивание текста не подсвечивает зону', async () => {
    const { fixture, zone } = setup();
    zone.dispatchEvent(dragEvent('dragenter', [], ['text/plain']));
    await fixture.whenStable();
    expect(zone.classList).not.toContain('fb-file-drop--over');
  });

  it('выключена: кнопка не нажимается, брошенный файл не принимается', async () => {
    const { fixture, host, zone, button, drag } = setup();
    host.disabled.set(true);
    await fixture.whenStable();
    expect(button().disabled).toBe(true);
    expect(zone.getAttribute('aria-disabled')).toBe('true');
    await drag('dragenter', [file('a.xlsx')]);
    expect(zone.classList).not.toContain('fb-file-drop--over');
    await drag('drop', [file('a.xlsx')]);
    expect(host.selected).toEqual([]);
  });

  it('загрузка: кружок, aria-busy у кнопки (не у группы), бросок не принимается', async () => {
    const { fixture, host, zone, button, drag } = setup();
    const before = button();
    host.loading.set(true);
    await fixture.whenStable();
    expect(zone.hasAttribute('aria-busy')).toBe(false);
    expect(zone.querySelector('fb-spinner')).not.toBeNull();
    expect(button()).toBe(before);
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(button().classList).toContain('fb-button--loading');
    await drag('dragenter', [file('a.xlsx')]);
    expect(zone.classList).not.toContain('fb-file-drop--over');
    await drag('drop', [file('a.xlsx')]);
    expect(host.selected).toEqual([]);
  });

  it('compact: подсказка, «или» и ссылка в одной строке; кнопка та же во всех состояниях', async () => {
    const { fixture, host, zone, button, choose } = setup();
    host.variant.set('compact');
    await fixture.whenStable();
    expect(zone.classList).toContain('fb-file-drop--compact');
    expect(zone.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Заголовок: перетащите файл сюда или выберите',
    );
    expect(button().classList).toContain('fb-button--text');
    expect(zone.querySelector('fb-icon')).toBeNull();
    const before = button();
    await choose(file('a.xlsx'));
    expect(button()).toBe(before);
    await choose(file('a.csv'));
    expect(button()).toBe(before);
    host.loading.set(true);
    await fixture.whenStable();
    expect(button()).toBe(before);
  });

  it('кнопка открывает окно выбора файла', () => {
    const { input, button } = setup();
    let opened = 0;
    input.addEventListener('click', (e) => {
      e.preventDefault();
      opened++;
    });
    button().click();
    expect(opened).toBe(1);
  });
});

describe('FileDrop в форме', () => {
  function setup() {
    const fixture = TestBed.createComponent(FormHost);
    fixture.detectChanges();
    const zone = (fixture.nativeElement as HTMLElement).querySelector(
      'fb-file-drop',
    ) as HTMLElement;
    const input = zone.querySelector('input') as HTMLInputElement;
    return { fixture, control: fixture.componentInstance.control, zone, input };
  }

  it('значение формы — принятые файлы; disable формы выключает зону', async () => {
    const { fixture, control, zone, input } = setup();
    const f = file('a.pdf');
    setFiles(input, [f]);
    await fixture.whenStable();
    expect(control.value).toEqual([f]);

    control.setValue(null);
    await fixture.whenStable();
    expect(zone.classList).not.toContain('fb-file-drop--chosen');

    control.disable();
    await fixture.whenStable();
    expect((zone.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('setValue([файл]) извне показывает «выбран»', async () => {
    const { fixture, control, zone } = setup();
    control.setValue([file('готовый.pdf')]);
    await fixture.whenStable();
    expect(zone.classList).toContain('fb-file-drop--chosen');
    expect(zone.textContent).toContain('готовый.pdf');
  });

  it('touched — при выборе и при броске файла, отказ значение не меняет', async () => {
    const { fixture, control, zone, input } = setup();
    expect(control.touched).toBe(false);
    setFiles(input, [file('a.png')]);
    await fixture.whenStable();
    expect(control.touched).toBe(true);
    expect(control.value).toBeNull();

    control.markAsUntouched();
    const f = file('b.pdf');
    zone.dispatchEvent(dragEvent('drop', [f]));
    await fixture.whenStable();
    expect(control.touched).toBe(true);
    expect(control.value).toEqual([f]);
  });
});

describe('FileDrop внутри fb-form-field', () => {
  it('подпись, подсказка и ошибка обёртки связаны с кнопкой выбора', async () => {
    const fixture = TestBed.createComponent(FieldHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const label = root.querySelector('label') as HTMLLabelElement;
    const button = root.querySelector('fb-file-drop button') as HTMLButtonElement;
    const hint = root.querySelector('.fb-form-field__hint') as HTMLElement;
    const error = root.querySelector('.fb-form-field__error') as HTMLElement;

    expect(button.id).toBeTruthy();
    expect(label.htmlFor).toBe(button.id);
    expect(root.querySelector('.fb-form-field__required')).not.toBeNull();
    const ids = (button.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids).toContain(hint.id);
    expect(button.hasAttribute('aria-invalid')).toBe(false);
    expect(error.textContent?.trim()).toBe('');

    fixture.componentInstance.control.markAsTouched();
    await fixture.whenStable();
    expect(error.textContent?.trim()).toBe('Выберите файл');
    expect(button.getAttribute('aria-invalid')).toBe('true');
    // Ошибку обёртка добавляет в описание кнопки, когда она видна.
    expect((button.getAttribute('aria-describedby') ?? '').split(' ')).toContain(error.id);

    // Клик по рамке обёртки мимо кнопки ставит фокус на кнопку.
    (root.querySelector('.fb-form-field__box') as HTMLElement).click();
    expect(document.activeElement).toBe(button);
  });
});
