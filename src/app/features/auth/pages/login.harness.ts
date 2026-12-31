import { ComponentHarness } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';

// CDK harness for what the sign-in page draws itself; its fields, button and banners have their
// own harnesses.
export class LoginHarness extends ComponentHarness {
  static hostSelector = 'sspc-login';

  private readonly bannerSlot = this.locatorForOptional('[data-slot="login-banner"] sspc-banner');
  private readonly references = this.locatorForAll('[src], [href], link, script, iframe');
  private readonly ornaments = this.locatorForAll('.sspc-login__ornament');
  private readonly passwordInput = this.locatorFor('input[autocomplete="current-password"]');
  private readonly submit = this.locatorFor('button[type="submit"]');

  async hasBannerInItsSlot(): Promise<boolean> {
    return (await this.bannerSlot()) !== null;
  }

  async externalReferenceCount(): Promise<number> {
    return (await this.references()).length;
  }

  async ornamentCount(): Promise<number> {
    return (await this.ornaments()).length;
  }

  // The elements themselves, for what has to be read once the page is gone or compared by
  // identity, which a harness cannot do.
  async passwordElement(): Promise<Element> {
    return TestbedHarnessEnvironment.getNativeElement(await this.passwordInput());
  }

  async submitElement(): Promise<Element> {
    return TestbedHarnessEnvironment.getNativeElement(await this.submit());
  }
}
