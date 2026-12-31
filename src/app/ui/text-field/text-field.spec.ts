// Table-driven spec for SspcTextField (contracts/ui-components.md §SspcTextField, FR-008).
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { expectNoA11yViolations } from '@sspc/testing/a11y';
import { SspcFormError } from '../form-error/form-error';
import { SspcTextField } from './text-field';
import { TextFieldHarness } from './text-field.harness';

@Component({
  imports: [ReactiveFormsModule, SspcTextField, SspcFormError],
  template: `
    <sspc-text-field
      label="Senha"
      [type]="type()"
      [tag]="tag()"
      autocomplete="current-password"
      inputmode="text"
      [invalid]="invalid()"
      [revealable]="revealable()"
      [formControl]="control"
    >
      <sspc-form-error error id="pw-error">{{
        invalid() ? 'Informe sua senha.' : ''
      }}</sspc-form-error>
    </sspc-text-field>
    <button type="button" id="outside">fora</button>
  `,
})
class Host {
  readonly type = signal<'text' | 'email' | 'password'>('password');
  readonly tag = signal('');
  readonly invalid = signal(false);
  readonly revealable = signal(true);
  readonly control = new FormControl('', { nonNullable: true });
}

interface Options {
  type?: 'text' | 'email' | 'password';
  tag?: string;
  invalid?: boolean;
  revealable?: boolean;
  value?: string;
  disabled?: boolean;
}

async function setup(options: Options = {}) {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  if (options.type) host.type.set(options.type);
  if (options.tag) host.tag.set(options.tag);
  if (options.invalid) host.invalid.set(true);
  if (options.revealable === false) host.revealable.set(false);
  if (options.value) host.control.setValue(options.value);
  if (options.disabled) host.control.disable();
  document.body.appendChild(fixture.nativeElement);
  const field = await TestbedHarnessEnvironment.loader(fixture).getHarness(TextFieldHarness);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, host, field, root };
}

describe('SspcTextField', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it.each([{ name: 'given a label, then it is bound to the input' }])('$name', async () => {
    // given / when
    const { field } = await setup();
    // then
    expect(await field.label()).toBe('Senha');
    expect(await field.isLabelBound()).toBe(true);
  });

  it.each([{ name: 'given an email type, then the input gets the type, autocomplete and inputmode' }])('$name', async () => {
    // given / when
    const { field } = await setup({ type: 'email' });
    // then
    expect(await field.inputType()).toBe('email');
    expect(await field.attribute('autocomplete')).toBe('current-password');
    expect(await field.attribute('inputmode')).toBe('text');
  });

  it.each([
    { name: 'given spaces around the text, then they are kept', input: '  synthetic  ' },
    { name: 'given a value longer than any limit, then it is not cut', input: 'a'.repeat(1000) },
  ])('$name', async ({ input }) => {
    // given
    const { host, field } = await setup();
    // when
    await field.setValue(input);
    // then
    expect(host.control.value).toBe(input);
    expect(await field.value()).toBe(input);
    expect(await field.attribute('maxlength')).toBeNull();
  });

  it.each([{ name: 'given a value set by the form control, then the input shows it and no attribute has it' }])('$name', async () => {
    // given
    const { host, field, root } = await setup();
    // when
    host.control.setValue('synthetic-secret');
    // then
    expect(await field.value()).toBe('synthetic-secret');
    const attributes = Array.from(root.querySelectorAll('*')).flatMap((element) =>
      Array.from(element.attributes).map((attribute) => attribute.value),
    );
    expect(attributes.filter((value) => value.includes('synthetic-secret'))).toEqual([]);
  });

  it.each([
    {
      name: 'given an invalid field with an error, then the input is marked and described',
      input: true,
      output: { invalid: 'true', describedBy: 'pw-error' },
    },
    {
      name: 'given a valid field, then the input is neither marked nor described',
      input: false,
      output: { invalid: null, describedBy: null },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { field } = await setup({ invalid: input });
    // then
    expect(await field.attribute('aria-invalid')).toBe(output.invalid);
    expect(await field.attribute('aria-describedby')).toBe(output.describedBy);
  });

  it.each([
    {
      name: 'given the reveal control activated once, then the password is shown',
      input: 1,
      output: { type: 'text', pressed: true, label: 'Ocultar senha' },
    },
    {
      name: 'given the reveal control activated twice, then it is a password again',
      input: 2,
      output: { type: 'password', pressed: false, label: 'Mostrar senha' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { field, root } = await setup({ value: 'synthetic' });
    await field.focus();
    root.querySelector('input')?.setSelectionRange(3, 3);
    // when
    for (let click = 0; click < input; click++) await field.toggleReveal();
    // then
    expect(await field.inputType()).toBe(output.type);
    expect(await field.isRevealPressed()).toBe(output.pressed);
    expect(await field.revealLabel()).toBe(output.label);
    expect(await field.value()).toBe('synthetic');
    expect(root.querySelector('input')?.selectionStart).toBe(3);
  });

  it.each([
    { name: 'given a text field marked revealable, then there is no control', input: 'text' },
    { name: 'given an email field marked revealable, then there is no control', input: 'email' },
  ] as const)('$name', async ({ input }) => {
    // given / when
    const { field } = await setup({ type: input });
    // then
    expect(await field.hasReveal()).toBe(false);
  });

  it.each([
    { name: 'given focus leaves the input and control, then it is masked', input: 'leave' },
    { name: 'given the app is hidden, then it is masked', input: 'hide' },
    { name: 'given the page is restored, then it is masked', input: 'restore' },
  ])('$name', async ({ input }) => {
    // given
    const { fixture, field, root } = await setup({ value: 'synthetic' });
    await field.focus();
    await field.toggleReveal();
    // when
    if (input === 'leave') {
      root.querySelector<HTMLButtonElement>('#outside')?.focus();
    } else if (input === 'hide') {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    } else {
      window.dispatchEvent(new Event('pageshow'));
    }
    await fixture.whenStable();
    // then
    expect(await field.inputType()).toBe('password');
    expect(await field.isRevealPressed()).toBe(false);
  });

  it.each([{ name: 'given focus moves from the input to the control, then the password stays shown' }])('$name', async () => {
    // given
    const { field, root } = await setup({ value: 'synthetic' });
    await field.focus();
    await field.toggleReveal();
    // when
    root.querySelector<HTMLButtonElement>('.sspc-text-field__reveal')?.focus();
    // then
    expect(await field.inputType()).toBe('text');
  });

  it.each([{ name: 'given a tag, then it is shown next to the label' }])('$name', async () => {
    // given / when
    const { field } = await setup({ tag: 'Privado' });
    // then
    expect(await field.tag()).toBe('Privado');
  });

  it.each([{ name: 'given a disabled control, then the input is disabled' }])('$name', async () => {
    // given / when
    const { field } = await setup({ disabled: true });
    // then
    expect(await field.isDisabled()).toBe(true);
  });

  it.each([{ name: 'given focus, then the input is focused' }])('$name', async () => {
    // given
    const { field } = await setup();
    // when
    await field.focus();
    // then
    expect(await field.isFocused()).toBe(true);
  });

  it.each([
    { name: 'empty', input: {} },
    { name: 'filled', input: { type: 'text' as const, value: 'Nome' } },
    { name: 'invalid', input: { invalid: true } },
    { name: 'disabled', input: { disabled: true } },
    { name: 'password hidden', input: { value: 'synthetic' } },
    { name: 'password shown', input: { value: 'synthetic' }, show: true },
  ])('given the $name state, then axe finds no violation', async ({ input, show }) => {
    // given
    const { field, root } = await setup(input);
    // when
    if (show) await field.toggleReveal();
    // then
    await expectNoA11yViolations(root);
  });
});
