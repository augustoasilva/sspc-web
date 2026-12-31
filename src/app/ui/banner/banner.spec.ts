// Table-driven spec for SspcBanner (contracts/ui-components.md, T036).
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { expectNoA11yViolations } from '@sspc/testing/a11y';
import { SspcBanner } from './banner';
import { BannerHarness } from './banner.harness';

@Component({
  imports: [SspcBanner],
  template: `
    <sspc-banner [tone]="tone()" [actionLabel]="actionLabel()" [busy]="busy()" (action)="actions = actions + 1">
      {{ message() }}
    </sspc-banner>
  `,
})
class BannerHost {
  readonly tone = signal<'info' | 'error'>('info');
  readonly actionLabel = signal<string | undefined>('Atualizar agora');
  readonly busy = signal(false);
  readonly message = signal('Nova versão disponível. Toque para atualizar.');
  actions = 0;
}

async function setup(init: { tone?: 'info' | 'error'; actionLabel?: string | undefined; busy?: boolean; message?: string } = {}) {
  TestBed.configureTestingModule({ imports: [BannerHost] });
  const fixture = TestBed.createComponent(BannerHost);
  const host = fixture.componentInstance;
  if (init.tone) host.tone.set(init.tone);
  if ('actionLabel' in init) host.actionLabel.set(init.actionLabel);
  if (init.busy !== undefined) host.busy.set(init.busy);
  if (init.message) host.message.set(init.message);
  fixture.detectChanges();
  const banner = await TestbedHarnessEnvironment.loader(fixture).getHarness(BannerHarness);
  return { fixture, host, banner };
}

describe('SspcBanner', () => {
  it.each([
    {
      name: 'given an action label, when the action is clicked, then the action output emits once',
      input: { actionLabel: 'Atualizar agora' },
      output: { hasAction: true, emits: 1 },
    },
    {
      name: 'given no action label, when rendered, then no button is rendered and no action can emit',
      input: { actionLabel: undefined },
      output: { hasAction: false, emits: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { host, banner } = await setup({ actionLabel: input.actionLabel });
    // when
    if (output.hasAction) await banner.clickAction();
    // then
    expect(await banner.hasAction()).toBe(output.hasAction);
    expect(host.actions).toBe(output.emits);
  });

  it.each([
    {
      name: 'given busy with an action, when it renders, then the action is loading and disabled',
      input: { busy: true },
      output: { busy: true, disabled: true },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { fixture, banner } = await setup(input);
    // when
    fixture.detectChanges();
    // then
    expect(await banner.actionIsBusy()).toBe(output.busy);
    expect(await banner.actionIsDisabled()).toBe(output.disabled);
  });

  it.each([
    {
      name: 'given busy with no action, when it renders, then it shows a spinner and reports busy',
      input: { actionLabel: undefined, busy: true },
      output: true,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { fixture, banner } = await setup(input);
    // when / then
    expect(await banner.isBusy()).toBe(output);
    expect(fixture.nativeElement.querySelector('.sspc-banner__spinner')).not.toBeNull();
    await expectNoA11yViolations(fixture.nativeElement.querySelector('sspc-banner') as HTMLElement);
  });

  it.each([
    {
      name: 'given a long message with an action, when it renders, then the message truncates on one line',
      input: {
        message: 'Uma mensagem bem longa que precisa ficar em uma linha e deixar a ação visível.',
      },
      output: true,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { banner } = await setup(input);
    // when / then
    expect(await banner.isMessageTruncated()).toBe(output);
  });

  it.each([
    {
      name: 'given a message with no action, when it renders, then it wraps instead of truncating',
      input: {
        actionLabel: undefined,
        message: 'Conexão insegura. Abra o endereço HTTPS confiável para instalar e usar offline.',
      },
      output: false,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { banner } = await setup(input);
    // when / then
    expect(await banner.isMessageTruncated()).toBe(output);
  });

  it.each([
    {
      name: 'given tone error, when it renders, then the banner reports the error tone',
      input: 'error' as const,
      output: 'error',
    },
    {
      name: 'given tone info, when it renders, then the banner reports the info tone',
      input: 'info' as const,
      output: 'info',
    },
  ])('$name', async ({ input: tone, output }) => {
    // given / when
    const { banner } = await setup({ tone, actionLabel: undefined });
    // then
    expect(await banner.tone()).toBe(output);
  });

  it.each([
    {
      name: 'given no action, when it renders, then axe reports no violations',
      input: { actionLabel: undefined },
      output: 'sspc-banner',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { fixture } = await setup(input);
    // when / then
    await expectNoA11yViolations(fixture.nativeElement.querySelector(output) as HTMLElement);
  });
});
