import { Component, inject } from '@angular/core';
import { BudgetStateService } from './core/state/budget-state.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly budgetState = inject(BudgetStateService);

  constructor() {
    this.budgetState.initialize();
  }
}
