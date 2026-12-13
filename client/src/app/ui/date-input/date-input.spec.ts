import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { TuiDay } from '@taiga-ui/cdk';
import { provideFbprintTheme } from '../../../theme/provide-fbprint-theme';
import { FormField } from '../form-field/form-field';
import { DateInput, DateLike } from './date-input';
import { IsoDateTransformer, isoDateRange, parseIsoDay, toDay, todayIso } from './date-value';

describe('date-value', () => {
  it('parseIsoDay: только настоящие даты YYYY-MM-DD', () => {
    expect(parseIsoDay('2026-12-11')?.toJSON()).toBe('2026-12-11');
    expect(parseIsoDay('2026-02-30')).toBeNull();
    expect(parseIsoDay('11.12.2026')).toBeNull();
    expect(parseIsoDay('')).toBeNull();
    expect(parseIsoDay(null)).toBeNull();
  });

  it('toDay: Date — местная дата без времени', () => {
    expect(toDay(new Date(2026, 11, 11, 23, 59))?.toJSON()).toBe('2026-12-11');
    expect(toDay(new Date('нет'))).toBeNull();
    expect(toDay(undefined)).toBeNull();
  });

  it('todayIso — сегодня строкой ISO', () => {
    expect(todayIso()).toBe(TuiDay.currentLocal().toJSON());
  });

  it('IsoDateTransformer: TuiDay ⇄ строка ISO', () => {
    const t = new IsoDateTransformer();
    expect(t.toControlValue(new TuiDay(2027, 2, 5))).toBe('2027-03-05');
    expect(t.toControlValue(null)).toBeNull();
    expect(t.fromControlValue('2027-03-05')?.daySame(new TuiDay(2027, 2, 5))).toBe(true);
    expect(t.fromControlValue(null)).toBeNull();
  });

  it('isoDateRange: ошибки строкой с датой ДД.ММ.ГГГГ, границы — и функциями', () => {
    const validator = isoDateRange('2026-12-10', () => new Date(2026, 11, 20));
    expect(validator(new FormControl('2026-12-09'))).toEqual({ minDate: 'Не раньше 10.12.2026' });
    expect(validator(new FormControl('2026-12-21'))).toEqual({ maxDate: 'Не позже 20.12.2026' });
    expect(validator(new FormControl('2026-12-10'))).toBeNull();
    expect(validator(new FormControl('2026-02-30'))).toEqual({
      invalidDate: 'Введите дату в формате ДД.ММ.ГГГГ',
    });
    expect(validator(new FormControl(null))).toBeNull();
    expect(isoDateRange()(new FormControl('1900-01-01'))).toBeNull();
  });
});

@Component({
  imports: [FormField, DateInput, ReactiveFormsModule],
  template: `
    <fb-form-field label="Дата">
      <fb-date-input [formControl]="control" [min]="min()" [max]="max()" />
    </fb-form-field>
  `,
})
class Host {
  readonly control = new FormControl<string | null>(null, Validators.required);
  readonly min = signal<DateLike>(null);
  readonly max = signal<DateLike>(null);
}

describe('DateInput', () => {
  async function setup() {
    TestBed.configureTestingModule({ providers: [provideFbprintTheme()] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      input: el.querySelector('fb-date-input input') as HTMLInputElement,
    };
  }

  it('значение контрола ISO показывается как ДД.ММ.ГГГГ', async () => {
    const { fixture, host, input } = await setup();
    host.control.setValue('2026-12-27');
    await fixture.whenStable();
    expect(input.value).toBe('27.12.2026');
    host.control.setValue(null);
    await fixture.whenStable();
    expect(input.value).toBe('');
  });

  it('связь с обёрткой: id, aria-required, на компьютере type="text"', async () => {
    const { fixture, input } = await setup();
    const label = (fixture.nativeElement as HTMLElement).querySelector('label');
    expect(label?.getAttribute('for')).toBe(input.id);
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(input.type).toBe('text');
  });

  it('выключенный контрол выключает поле', async () => {
    const { fixture, host, input } = await setup();
    host.control.disable();
    await fixture.whenStable();
    expect(input.disabled).toBe(true);
  });
});
