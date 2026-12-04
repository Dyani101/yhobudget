import { TestBed } from '@angular/core/testing';
import { BUDGET_STORAGE_KEY } from './core/persistence/budget.repository';
import { FINANCIAL_EVENT_STORAGE_KEY } from './core/persistence/local-storage-event-store';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem(BUDGET_STORAGE_KEY);
    localStorage.removeItem(FINANCIAL_EVENT_STORAGE_KEY);
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  it('renders the YhoBudget welcome screen', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Make room for what matters.');
    expect(compiled.querySelector('[role="status"]')?.textContent).toContain(
      'synthetic starter data is saved locally',
    );
    expect(compiled.querySelector('[role="status"]')?.textContent).toContain(
      'ledger entries replayed by the financial engine',
    );
    expect(localStorage.getItem(BUDGET_STORAGE_KEY)).not.toBeNull();
    expect(localStorage.getItem(FINANCIAL_EVENT_STORAGE_KEY)).not.toBeNull();
  });
});
