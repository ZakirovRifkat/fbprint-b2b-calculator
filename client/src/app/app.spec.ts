import { TestBed } from '@angular/core/testing';
import { ResolveStart, Router, provideRouter } from '@angular/router';
import { ReplaySubject, filter, firstValueFrom } from 'rxjs';
import { provideFbprintTheme } from '../theme/provide-fbprint-theme';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideFbprintTheme()],
    }).compileComponents();
  });

  it('создаётся и оборачивает страницу в tui-root', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('tui-root')).not.toBeNull();
  });

  it('открывает раздел заявок по старой ссылке и отмечает текущую вкладку', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/#orders');
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(router.url).toBe('/orders');
    expect(host.querySelector('main h1')?.textContent).toBe('Заявки');
    expect(host.querySelector('nav a[aria-current="page"]')?.textContent?.trim()).toBe('Заявки');
  });

  it('показывает общую заготовку, пока маршрут получает данные', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const orders = routes.find(({ path }) => path === 'orders')!;
    const ready = new ReplaySubject<boolean>(1);
    router.resetConfig([{ ...orders, resolve: { ready: () => ready } }]);
    const resolving = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof ResolveStart)),
    );
    const navigation = router.navigateByUrl('/orders');
    await resolving;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('main')?.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector('main fb-skeleton')).not.toBeNull();
    expect(host.querySelector('main h1')).toBeNull();

    ready.next(true);
    await navigation;
    await fixture.whenStable();
    expect(host.querySelector('main')?.getAttribute('aria-busy')).toBe('false');
    expect(host.querySelector('main fb-skeleton')).toBeNull();
    expect(host.querySelector('main h1')?.textContent).toBe('Заявки');
  });
});
