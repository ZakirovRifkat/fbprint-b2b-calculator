import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TuiRoot } from '@taiga-ui/core';
import { provideFbprintTheme } from '../../../theme/provide-fbprint-theme';
import { FbToast } from './toast';

@Component({
  imports: [TuiRoot],
  template: '<tui-root />',
})
class Host {}

describe('FbToast', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<Host>>;
  let toast: FbToast;
  let notification: () => HTMLElement | null;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideFbprintTheme()] });
    fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    toast = TestBed.inject(FbToast);
    notification = () => fixture.nativeElement.querySelector('[role="status"]');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    toast.dismiss();
    vi.useRealTimers();
    fixture.destroy();
  });

  it('скрывает обычное уведомление через пять секунд', () => {
    toast.show('Сохранено');
    vi.advanceTimersByTime(4999);
    expect(notification()?.textContent).toContain('Сохранено');
    vi.advanceTimersByTime(1);
    expect(notification()).toBeNull();
  });

  it('откладывает закрытие под курсором и перезапускает отсчёт после ухода', () => {
    toast.show('Сохранено');
    vi.advanceTimersByTime(4000);
    notification()?.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(6000);
    expect(notification()).not.toBeNull();
    notification()?.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(4999);
    expect(notification()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(notification()).toBeNull();
  });
});
