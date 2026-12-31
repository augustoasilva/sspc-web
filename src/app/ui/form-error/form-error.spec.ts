// Table-driven spec for SspcFormError (contracts/ui-components.md §SspcFormError).
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expectNoA11yViolations } from '@sspc/testing/a11y';
import { SspcFormError } from './form-error';
import { FormErrorHarness } from './form-error.harness';

@Component({
  imports: [SspcFormError],
  template: `<sspc-form-error id="field-error">{{ message() }}</sspc-form-error>`,
})
class Host {
  readonly message = signal('');
}

async function setup(message: string) {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.message.set(message);
  const error = await TestbedHarnessEnvironment.loader(fixture).getHarness(FormErrorHarness);
  return { fixture, error };
}

describe('SspcFormError', () => {
  it.each([
    {
      name: 'given a message, when it renders, then the text is shown with the error icon',
      input: 'Informe seu e-mail.',
      output: { text: 'Informe seu e-mail.', icon: true },
    },
    {
      name: 'given no message, when it renders, then no icon and no text are shown',
      input: '',
      output: { text: '', icon: false },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { error } = await setup(input);
    // then
    expect(await error.message()).toBe(output.text);
    expect(await error.hasIcon()).toBe(output.icon);
  });

  it.each([
    {
      name: 'given the message changes, when the message changes, then the new text replaces it',
      input: 'B',
      output: 'B',
    },
    {
      name: 'given the message is cleared, when the message changes, then nothing is shown',
      input: '',
      output: '',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { fixture, error } = await setup('A');
    // when
    fixture.componentInstance.message.set(input);
    // then
    expect(await error.message()).toBe(output);
    expect(await error.hasIcon()).toBe(output !== '');
  });

  it.each([
    {
      name: 'given an id, when it renders, then the polite live region carries it',
      input: 'A',
      output: { id: 'field-error', politeness: 'polite' },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { error } = await setup(input);
    // then
    expect(await error.id()).toBe(output.id);
    expect(await error.politeness()).toBe(output.politeness);
  });

  it.each([
    {
      name: 'given a message, when it is checked, then axe finds no violation',
      input: 'A',
      output: 'A',
    },
    {
      name: 'given no message, when it is checked, then axe finds no violation',
      input: '',
      output: '',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { fixture } = await setup(input);
    // when / then
    await expectNoA11yViolations(fixture);
    expect(fixture.nativeElement.textContent.trim()).toBe(output);
  });
});
