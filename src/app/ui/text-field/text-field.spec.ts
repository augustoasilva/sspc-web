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

  it.each([
    {
      name: 'given a label, when it renders, then it is bound to the input',
      input: {},
      output: { label: 'Senha', bound: true },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { field } = await setup(input);
    // then
    expect(await field.label()).toBe(output.label);
    expect(await field.isLabelBound()).toBe(output.bound);
  });

  it.each([
    {
      name: 'given an email type, when it renders, then the input has its type, autocomplete and inputmode',
      input: { type: 'email' as const },
      output: { type: 'email', autocomplete: 'current-password', inputmode: 'text' },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { field } = await setup(input);
    // then
    expect(await field.inputType()).toBe(output.type);
    expect(await field.attribute('autocomplete')).toBe(output.autocomplete);
    expect(await field.attribute('inputmode')).toBe(output.inputmode);
  });

  it.each([
    {
      name: 'given spaces around the text, when typed, then they are kept',
      input: '  synthetic  ',
      output: null,
    },
    {
      name: 'given a value longer than any limit, when typed, then it is not cut',
      input: 'a'.repeat(1000),
      output: null,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { host, field } = await setup();
    // when
    await field.setValue(input);
    // then
    expect(host.control.value).toBe(input);
    expect(await field.value()).toBe(input);
    expect(await field.attribute('maxlength')).toBe(output);
  });

  it.each([
    {
      name: 'given a form control, when it sets a value, then the input shows it and no attribute has it',
      input: 'synthetic-secret',
      output: [] as string[],
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { host, field, root } = await setup();
    // when
    host.control.setValue(input);
    // then
    expect(await field.value()).toBe(input);
    const attributes = Array.from(root.querySelectorAll('*')).flatMap((element) =>
      Array.from(element.attributes).map((attribute) => attribute.value),
    );
    expect(attributes.filter((value) => value.includes(input))).toEqual(output);
  });

  it.each([
    {
      name: 'given an invalid field with an error, when the control is used, then the input is marked and described',
      input: true,
      output: { invalid: 'true', describedBy: 'pw-error' },
    },
    {
      name: 'given a valid field, when the control is used, then the input is neither marked nor described',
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
      name: 'given the reveal control activated once, when the control is used, then the password is shown',
      input: 1,
      output: { type: 'text', pressed: true, label: 'Ocultar senha' },
    },
    {
      name: 'given the reveal control activated twice, when the control is used, then it is a password again',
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
    {
      name: 'given a text field marked revealable, when it renders, then there is no control',
      input: 'text',
      output: false,
    },
    {
      name: 'given an email field marked revealable, when it renders, then there is no control',
      input: 'email',
      output: false,
    },
  ] as const)('$name', async ({ input, output }) => {
    // given / when
    const { field } = await setup({ type: input });
    // then
    expect(await field.hasReveal()).toBe(output);
  });

  it.each([
    {
      name: 'given focus leaves the input and control, when the person looks away, then it is masked',
      input: 'leave',
      output: 'password',
    },
    {
      name: 'given the app is hidden, when the person looks away, then it is masked',
      input: 'hide',
      output: 'password',
    },
    {
      name: 'given the page is restored, when the person looks away, then it is masked',
      input: 'restore',
      output: 'password',
    },
  ])('$name', async ({ input, output }) => {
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
    expect(await field.inputType()).toBe(output);
    expect(await field.isRevealPressed()).toBe(false);
  });

  it.each([
    {
      name: 'given a shown password, when focus moves from the input to the control, then it stays shown',
      input: { value: 'synthetic' },
      output: 'text',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { field, root } = await setup(input);
    await field.focus();
    await field.toggleReveal();
    // when
    root.querySelector<HTMLButtonElement>('.sspc-text-field__reveal')?.focus();
    // then
    expect(await field.inputType()).toBe(output);
  });

  it.each([
    {
      name: 'given a tag, when it renders, then the tag is shown next to the label',
      input: { tag: 'Privado' },
      output: 'Privado',
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { field } = await setup(input);
    // then
    expect(await field.tag()).toBe(output);
  });

  it.each([
    {
      name: 'given a disabled control, when it renders, then the input is disabled',
      input: { disabled: true },
      output: true,
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { field } = await setup(input);
    // then
    expect(await field.isDisabled()).toBe(output);
  });

  it.each([
    {
      name: 'given an unfocused field, when it is focused, then the input has focus',
      input: {},
      output: true,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { field } = await setup(input);
    // when
    await field.focus();
    // then
    expect(await field.isFocused()).toBe(output);
  });

  it.each([
    { name: 'given an empty field', input: { options: {} }, output: 'password' },
    {
      name: 'given a filled field',
      input: { options: { type: 'text' as const, value: 'Nome' } },
      output: 'text',
    },
    { name: 'given an invalid field', input: { options: { invalid: true } }, output: 'password' },
    { name: 'given a disabled field', input: { options: { disabled: true } }, output: 'password' },
    {
      name: 'given a hidden password',
      input: { options: { value: 'synthetic' } },
      output: 'password',
    },
    {
      name: 'given a shown password',
      input: { options: { value: 'synthetic' }, show: true },
      output: 'text',
    },
  ])(
    '$name, when it renders, then axe finds no violation',
    async ({ input: { options, show }, output }) => {
      // given
      const { field, root } = await setup(options);
      // when
      if (show) await field.toggleReveal();
      // then
      expect(await field.inputType()).toBe(output);
      await expectNoA11yViolations(root);
    },
  );
});
