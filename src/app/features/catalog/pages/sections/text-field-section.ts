import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { SspcFormError } from '@sspc/ui/form-error/form-error';
import { SspcTextField } from '@sspc/ui/text-field/text-field';

let nextSection = 0;

// Catalogue section for SspcTextField: empty, filled, invalid, disabled and password (hidden,
// and shown through its own control).
@Component({
  selector: 'sspc-text-field-section',
  imports: [ReactiveFormsModule, SspcFormError, SspcTextField],
  templateUrl: './text-field-section.html',
  styleUrls: ['./section.scss'],
})
export class TextFieldSection {
  protected readonly errorId = `catalog-field-error-${nextSection++}`;
  protected readonly empty = new FormControl('', { nonNullable: true });
  protected readonly filled = new FormControl('nome@example.com', { nonNullable: true });
  protected readonly invalid = new FormControl('nome', { nonNullable: true });
  protected readonly disabled = new FormControl(
    { value: 'Nome da pessoa', disabled: true },
    { nonNullable: true },
  );
  protected readonly secret = new FormControl('exemplo', { nonNullable: true });
  protected readonly secretEmpty = new FormControl('', { nonNullable: true });
}
