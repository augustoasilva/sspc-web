import { ComponentHarness, TestKey } from '@angular/cdk/testing';

// CDK harness for SspcTextField.
export class TextFieldHarness extends ComponentHarness {
  static hostSelector = 'sspc-text-field';

  private readonly input = this.locatorFor('input');
  private readonly labelElement = this.locatorFor('label');
  private readonly reveal = this.locatorForOptional('button.sspc-text-field__reveal');

  async label(): Promise<string> {
    return (await this.labelElement()).text();
  }

  async isLabelBound(): Promise<boolean> {
    const id = await (await this.input()).getAttribute('id');
    return !!id && (await (await this.labelElement()).getAttribute('for')) === id;
  }

  async tag(): Promise<string | null> {
    const tag = await this.locatorForOptional('.sspc-text-field__tag')();
    return tag ? tag.text() : null;
  }

  async attribute(name: string): Promise<string | null> {
    return (await this.input()).getAttribute(name);
  }

  async inputType(): Promise<string> {
    return (await this.input()).getProperty<string>('type');
  }

  async value(): Promise<string> {
    return (await this.input()).getProperty<string>('value');
  }

  // Sets the whole value at once, as paste and autofill do.
  async setValue(value: string): Promise<void> {
    const input = await this.input();
    await input.setInputValue(value);
    await input.dispatchEvent('input');
  }

  async type(text: string): Promise<void> {
    await (await this.input()).sendKeys(text);
  }

  async pressEnter(): Promise<void> {
    await (await this.input()).sendKeys(TestKey.ENTER);
  }

  async focus(): Promise<void> {
    await (await this.input()).focus();
  }

  async blur(): Promise<void> {
    await (await this.input()).blur();
  }

  async isFocused(): Promise<boolean> {
    return (await this.input()).isFocused();
  }

  async isDisabled(): Promise<boolean> {
    return (await this.input()).getProperty<boolean>('disabled');
  }

  async hasReveal(): Promise<boolean> {
    return (await this.reveal()) !== null;
  }

  async toggleReveal(): Promise<void> {
    const button = await this.reveal();
    if (!button) throw new Error('field has no reveal control');
    await button.click();
  }

  async revealLabel(): Promise<string | null> {
    return (await this.reveal())?.getAttribute('aria-label') ?? null;
  }

  async isRevealPressed(): Promise<boolean> {
    return (await (await this.reveal())?.getAttribute('aria-pressed')) === 'true';
  }
}
