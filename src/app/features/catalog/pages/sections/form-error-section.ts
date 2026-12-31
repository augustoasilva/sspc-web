import { Component } from '@angular/core';
import { SspcFormError } from '@sspc/ui/form-error/form-error';

let nextSection = 0;

// Catalogue section for SspcFormError: with a message and empty.
@Component({
  selector: 'sspc-form-error-section',
  imports: [SspcFormError],
  templateUrl: './form-error-section.html',
  styleUrls: ['./section.scss'],
})
export class FormErrorSection {
  // The section shows once per theme, so its ids carry a number.
  protected readonly id = `catalog-error-${nextSection++}`;
}
