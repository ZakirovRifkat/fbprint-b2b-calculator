import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFbprintTheme } from '../theme/provide-fbprint-theme';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideFbprintTheme()],
    }).compileComponents();
  });

  it('создаётся и оборачивает страницу в tui-root', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('tui-root')).not.toBeNull();
  });
});
