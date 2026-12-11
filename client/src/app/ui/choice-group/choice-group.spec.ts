import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ChoiceGroup, ChoiceOption, ChoiceOptionTemplate } from './choice-group';

const OPTIONS: ChoiceOption[] = [
  { value: 'a', label: 'Пункт 1' },
  { value: 'b', label: 'Пункт 2', description: 'Пояснение' },
  { value: 'c', label: 'Пункт 3', disabled: true },
];

@Component({
  imports: [ChoiceGroup],
  template: `
    <fb-choice-group
      label="Группа"
      [options]="options"
      [(value)]="value"
      [disabled]="disabled()"
      [appearance]="appearance()"
      describedBy="note"
    />
  `,
})
class ModelHost {
  readonly options = OPTIONS;
  readonly value = signal<string | null>('a');
  readonly disabled = signal(false);
  readonly appearance = signal<'tile' | 'pill'>('pill');
}

@Component({
  imports: [ChoiceGroup, ReactiveFormsModule],
  template: `<fb-choice-group label="Группа" [options]="options" [formControl]="control" />`,
})
class FormHost {
  readonly options = OPTIONS;
  readonly control = new FormControl<string | null>('b');
}

@Component({
  imports: [ChoiceGroup, FormsModule],
  template: `<fb-choice-group label="Группа" [options]="options" [(ngModel)]="picked" />`,
})
class NgModelHost {
  readonly options = OPTIONS;
  picked: string | null = null;
}

@Component({
  imports: [ChoiceGroup, ChoiceOptionTemplate],
  template: `
    <fb-choice-group label="Группа" [options]="options" value="a">
      <ng-template fbChoiceOption let-option let-checked="checked">
        <b class="custom">{{ option.label }}{{ checked ? ' ✓' : '' }}</b>
      </ng-template>
    </fb-choice-group>
  `,
})
class TemplateHost {
  readonly options = OPTIONS;
}

@Component({
  imports: [ChoiceGroup, ReactiveFormsModule],
  template: `
    <fb-choice-group
      label="Группа"
      [options]="options"
      [formControl]="control"
      [density]="density()"
      (valueChange)="emitted.push($event)"
      (optionActivate)="activated.push($event)"
    />
  `,
})
class EventsHost {
  readonly options = OPTIONS;
  readonly control = new FormControl<string | null>('a');
  readonly density = signal<'default' | 'compact'>('default');
  readonly emitted: (string | null)[] = [];
  readonly activated: string[] = [];
}

interface Item {
  readonly id: number;
}

@Component({
  imports: [ChoiceGroup],
  template: `
    <fb-choice-group label="Группа" [options]="options()" [value]="value" [compareWith]="byId" />
  `,
})
class CompareHost {
  readonly options = signal<ChoiceOption<Item>[]>([
    { value: { id: 1 }, label: 'Пункт 1' },
    { value: { id: 2 }, label: 'Пункт 2' },
  ]);
  readonly value: Item = { id: 2 };
  readonly byId = (a: Item, b: Item) => a.id === b.id;
}

function radios(root: HTMLElement): HTMLInputElement[] {
  return Array.from(root.querySelectorAll<HTMLInputElement>('input[type=radio]'));
}

describe('ChoiceGroup', () => {
  it('рисует радиогруппу с подписью и общим уникальным name', () => {
    const fixture = TestBed.createComponent(ModelHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const group = el.querySelector('[role=radiogroup]') as HTMLElement;
    const label = el.querySelector(`#${group.getAttribute('aria-labelledby')}`);
    expect(label?.textContent?.trim()).toBe('Группа');
    expect(group.getAttribute('aria-describedby')).toBe('note');
    const [a, b, c] = radios(el);
    expect(a.name).toMatch(/^fb-choice-group-\d+$/);
    expect(b.name).toBe(a.name);
    expect(a.checked).toBe(true);
    expect(c.disabled).toBe(true);
    expect(el.querySelector('.fb-choice-group__description')?.textContent).toBe('Пояснение');
    const classes = el.querySelector('fb-choice-group')?.classList;
    expect(classes).toContain('fb-choice-group--pill');
    expect(classes).toContain('fb-choice-group--default');
  });

  it('клик выбирает вариант и обновляет model', async () => {
    const fixture = TestBed.createComponent(ModelHost);
    fixture.detectChanges();
    const [, b] = radios(fixture.nativeElement);
    b.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.value()).toBe('b');
  });

  it('смена значения снаружи переставляет выбор', async () => {
    const fixture = TestBed.createComponent(ModelHost);
    fixture.detectChanges();
    fixture.componentInstance.value.set('b');
    await fixture.whenStable();
    const [a, b] = radios(fixture.nativeElement);
    expect(a.checked).toBe(false);
    expect(b.checked).toBe(true);
  });

  it('выключенная группа выключает все радиокнопки', async () => {
    const fixture = TestBed.createComponent(ModelHost);
    fixture.detectChanges();
    fixture.componentInstance.disabled.set(true);
    await fixture.whenStable();
    expect(radios(fixture.nativeElement).every((r) => r.disabled)).toBe(true);
  });

  it('вид tile попадает в класс', async () => {
    const fixture = TestBed.createComponent(ModelHost);
    fixture.detectChanges();
    fixture.componentInstance.appearance.set('tile');
    await fixture.whenStable();
    const host = (fixture.nativeElement as HTMLElement).querySelector('fb-choice-group');
    expect(host?.classList).toContain('fb-choice-group--tile');
  });

  it('работает с FormControl: значение, изменение, touched, disable', async () => {
    const fixture = TestBed.createComponent(FormHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const { control } = fixture.componentInstance;
    const [a, b] = radios(fixture.nativeElement);
    expect(b.checked).toBe(true);

    a.click();
    await fixture.whenStable();
    expect(control.value).toBe('a');
    expect(control.dirty).toBe(true);

    a.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: b }));
    expect(control.touched).toBe(false);
    a.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    expect(control.touched).toBe(true);

    control.setValue('b');
    await fixture.whenStable();
    expect(b.checked).toBe(true);

    control.disable();
    await fixture.whenStable();
    expect(a.disabled).toBe(true);
    expect(b.disabled).toBe(true);
  });

  it('работает с ngModel', async () => {
    const fixture = TestBed.createComponent(NgModelHost);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(radios(fixture.nativeElement).some((r) => r.checked)).toBe(false);
    radios(fixture.nativeElement)[1].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.picked).toBe('b');
  });

  it('свой шаблон получает вариант и признак выбора', () => {
    const fixture = TestBed.createComponent(TemplateHost);
    fixture.detectChanges();
    const custom = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.custom'),
    ).map((n) => n.textContent);
    expect(custom).toEqual(['Пункт 1 ✓', 'Пункт 2', 'Пункт 3']);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.fb-choice-group__text'),
    ).toBeNull();
  });
  it('writeValue не вызывает valueChange', async () => {
    const fixture = TestBed.createComponent(EventsHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.componentInstance;
    host.control.setValue('b');
    await fixture.whenStable();
    expect(radios(fixture.nativeElement)[1].checked).toBe(true);
    expect(host.emitted).toEqual([]);
    radios(fixture.nativeElement)[0].click();
    await fixture.whenStable();
    expect(host.emitted).toEqual(['a']);
  });

  it('если форма сразу вернула значение, отмечено оно', async () => {
    const fixture = TestBed.createComponent(EventsHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const { control } = fixture.componentInstance;
    control.valueChanges.subscribe((v) => {
      if (v !== 'a') {
        control.setValue('a');
      }
    });
    const [a, b] = radios(fixture.nativeElement);
    b.click();
    await fixture.whenStable();
    expect(control.value).toBe('a');
    expect(a.checked).toBe(true);
    expect(b.checked).toBe(false);
  });

  it('optionActivate — на каждое нажатие, в том числе по выбранному', async () => {
    const fixture = TestBed.createComponent(EventsHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const [a, b] = radios(fixture.nativeElement);
    a.click();
    b.click();
    b.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activated).toEqual(['a', 'b', 'b']);
    expect(fixture.componentInstance.emitted).toEqual(['b']);
  });

  it('плотность compact попадает в класс', async () => {
    const fixture = TestBed.createComponent(EventsHost);
    fixture.detectChanges();
    fixture.componentInstance.density.set('compact');
    await fixture.whenStable();
    const host = (fixture.nativeElement as HTMLElement).querySelector('fb-choice-group');
    expect(host?.classList).toContain('fb-choice-group--compact');
  });

  it('compareWith сравнивает значения своим способом', () => {
    const fixture = TestBed.createComponent(CompareHost);
    fixture.detectChanges();
    expect(radios(fixture.nativeElement).map((r) => r.checked)).toEqual([false, true]);
  });

  it('без вариантов — нет роли radiogroup', async () => {
    const fixture = TestBed.createComponent(CompareHost);
    fixture.componentInstance.options.set([]);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role=radiogroup]')).toBeNull();
    expect(radios(el)).toHaveLength(0);
  });
});
