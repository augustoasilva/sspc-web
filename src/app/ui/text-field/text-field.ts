import {
  Component,
  DestroyRef,
  ElementRef,
  booleanAttribute,
  computed,
  contentChild,
  forwardRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LucideCircleAlert, LucideEye, LucideEyeOff } from '@lucide/angular';
import { SspcFormError } from '../form-error/form-error';

export type TextFieldType = 'text' | 'email' | 'password';

let nextFieldId = 0;

// SspcTextField (contracts/ui-components.md). It binds no `maxlength`: an oversized value is
// rejected by the caller, never cut. A revealed password is masked again when focus leaves the
// field, when the app is hidden and when the page is restored (FR-008).
@Component({
  selector: 'sspc-text-field',
  imports: [LucideCircleAlert, LucideEye, LucideEyeOff],
  templateUrl: './text-field.html',
  styleUrl: './text-field.scss',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SspcTextField), multi: true },
  ],
  host: {
    '[class.sspc-text-field--invalid]': 'invalid()',
    '[class.sspc-text-field--disabled]': 'disabled()',
    '(document:visibilitychange)': 'onVisibilityChange()',
    '(window:pageshow)': 'mask()',
  },
})
export class SspcTextField implements ControlValueAccessor {
  readonly label = input.required<string>();
  readonly type = input<TextFieldType>('text');
  readonly tag = input<string>();
  readonly placeholder = input<string>();
  readonly autocomplete = input<string>();
  readonly inputmode = input<string>();
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly revealable = input(false, { transform: booleanAttribute });
  readonly showLabel = input('Mostrar senha');
  readonly hideLabel = input('Ocultar senha');

  protected readonly inputId = `sspc-text-field-${nextFieldId++}`;
  protected readonly value = signal('');
  protected readonly disabled = signal(false);
  protected readonly revealed = signal(false);
  protected readonly canReveal = computed(() => this.revealable() && this.type() === 'password');
  protected readonly inputType = computed(() =>
    this.canReveal() && this.revealed() ? 'text' : this.type(),
  );
  private readonly error = contentChild(SspcFormError);
  protected readonly describedBy = computed(() =>
    this.invalid() ? (this.error()?.id() ?? null) : null,
  );
  private readonly inputElement = viewChild<ElementRef<HTMLInputElement>>('input');

  private onChange: (value: string) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  constructor() {
    // A removed password field leaves no text behind in its detached input. The form control
    // has already let go of it by now, so the caller cannot clear it (FR-008).
    inject(DestroyRef).onDestroy(() => {
      const field = this.inputElement()?.nativeElement;
      if (field && this.type() === 'password') field.value = '';
    });
  }

  focus(): void {
    this.inputElement()?.nativeElement.focus();
  }

  mask(): void {
    this.revealed.set(false);
    // Set at once, so that nothing waits for the next render to hide the text.
    const field = this.inputElement()?.nativeElement;
    if (field && this.type() === 'password') field.type = 'password';
  }

  writeValue(value: string | null): void {
    this.value.set(value ?? '');
    // Also written at once: a cleared password must not wait for a render, which never comes
    // when the field is being destroyed (FR-008).
    const field = this.inputElement()?.nativeElement;
    if (field) field.value = value ?? '';
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
    if (disabled) this.mask();
  }

  protected onInput(value: string): void {
    this.value.set(value);
    this.onChange(value);
  }

  protected onFocusOut(event: FocusEvent): void {
    const control = event.currentTarget as HTMLElement;
    if (!control.contains(event.relatedTarget as Node | null)) this.mask();
  }

  protected onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') this.mask();
  }

  protected toggle(button: HTMLButtonElement): void {
    const field = this.inputElement()?.nativeElement;
    if (!field) return;
    // iOS does not focus a tapped button: without focus inside, leaving would not be seen.
    if (document.activeElement !== field) button.focus();
    const { selectionStart, selectionEnd } = field;
    this.revealed.update((shown) => !shown);
    field.type = this.revealed() ? 'text' : 'password';
    if (selectionStart !== null) field.setSelectionRange(selectionStart, selectionEnd);
  }
}
