import { ComponentHarness } from '@angular/cdk/testing';

// CDK harness for SspcFormError.
export class FormErrorHarness extends ComponentHarness {
  static hostSelector = 'sspc-form-error';

  async message(): Promise<string> {
    return (await this.locatorFor('.sspc-form-error__message')()).text();
  }

  async hasIcon(): Promise<boolean> {
    return (await this.locatorForOptional('.sspc-form-error__icon')()) !== null;
  }

  async id(): Promise<string | null> {
    return (await this.host()).getAttribute('id');
  }

  async politeness(): Promise<string | null> {
    return (await this.host()).getAttribute('aria-live');
  }
}
