import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Button } from '../../ui/button/button';
import { Card } from '../../ui/card/card';
import { FormField } from '../../ui/form-field/form-field';
import { PasswordInput } from '../../ui/password-input/password-input';
import { CalculatorCatalog } from './calculator-catalog';

@Component({
  selector: 'fb-calculator-login',
  imports: [Button, Card, FormField, PasswordInput, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-card aria-labelledby="catalog-access-title">
      @if (session.mode() === 'ready') {
        <h2 id="catalog-access-title">Доступ к калькулятору ограничен</h2>
        <p>У вашей учётной записи нет прав на просмотр каталога.</p>
        <button fbButton type="button" (click)="session.logout()">Сменить пароль доступа</button>
      } @else {
        <h2 id="catalog-access-title">Вход в каталог</h2>
        <form (submit)="$event.preventDefault(); submit()">
          <fb-form-field label="Пароль" [errorMessages]="{ required: 'Введите пароль' }">
            <fb-password-input [formControl]="password" />
          </fb-form-field>
          @if (session.message()) {
            <p role="alert">{{ session.message() }}</p>
          }
          <button fbButton type="submit" [loading]="session.mode() === 'loading'">Войти</button>
        </form>
      }
    </fb-card>
  `,
  styles: `
    :host {
      display: block;
      max-inline-size: 32rem;
      margin-inline: auto;
    }
    form {
      display: grid;
      gap: var(--space-4);
    }
    button {
      justify-self: start;
    }
  `,
})
export class CalculatorLogin {
  protected readonly session = inject(CalculatorCatalog);
  protected readonly password = new FormControl('', {
    nonNullable: true,
    validators: Validators.required,
  });

  protected async submit(): Promise<void> {
    this.password.markAsTouched();
    if (!this.password.value.trim() || this.session.mode() === 'loading') return;
    const password = this.password.value;
    this.password.disable();
    try {
      await this.session.login(password);
    } finally {
      this.password.reset();
      this.password.enable();
    }
  }
}
