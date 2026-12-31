import { ObserversModule } from '@angular/cdk/observers';
import { Component, ElementRef, afterNextRender, input, signal, viewChild } from '@angular/core';
import { LucideCircleAlert } from '@lucide/angular';

// SspcFormError (contracts/ui-components.md). The live region stays in the page while empty, so
// that a message that appears later is announced; the icon shows only with a message.
@Component({
  selector: 'sspc-form-error',
  imports: [ObserversModule, LucideCircleAlert],
  templateUrl: './form-error.html',
  styleUrl: './form-error.scss',
  host: {
    'aria-live': 'polite',
    '[attr.id]': 'id()',
    '[class.sspc-form-error--shown]': 'hasMessage()',
  },
})
export class SspcFormError {
  readonly id = input.required<string>();
  protected readonly hasMessage = signal(false);
  private readonly message = viewChild.required<ElementRef<HTMLElement>>('message');

  constructor() {
    afterNextRender(() => this.read());
  }

  protected read(): void {
    this.hasMessage.set(!!this.message().nativeElement.textContent?.trim());
  }
}
