// Spec for the development catalogue (T077, FR-024, Principle V). The catalogue shows every
// shared component with all its variants and states, in both themes; it is excluded from
// production by the build constant (T084, research R-15).
import { FormControl } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { UnsavedWork } from '@sspc/core/unsaved-work';
import { Auth } from '@sspc/core/auth/auth';
import { FakeAuth } from '@sspc/testing/fakes';
import { CatalogPage } from './catalog';

const SECTIONS = [
  'button',
  'banner',
  'dialog',
  'status-chip',
  'list-row',
  'app-bar',
  'tab-bar',
  'form-error',
  'text-field',
];

function render() {
  TestBed.configureTestingModule({
    imports: [CatalogPage],
    providers: [{ provide: Auth, useValue: new FakeAuth('unauthenticated') }],
  });
  const fixture = TestBed.createComponent(CatalogPage);
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
}

describe('CatalogPage', () => {
  it.each(
    SECTIONS.map((id) => ({
      name: `given the catalogue, when it renders, then the ${id} component has its section`,
      input: `[data-section="${id}"]`,
      output: true,
    })),
  )('$name', ({ input, output }) => {
    // given / when
    const { root } = render();
    // then
    expect(root.querySelector(input) !== null).toBe(output);
  });

  it.each([
    {
      name: 'given the button section, when the catalogue renders, then all four variants are rendered',
      input: '[data-variant]',
      output: ['primary', 'secondary', 'ghost', 'destructive'],
    },
    {
      name: 'given the button section, when the catalogue renders, then the loading and disabled states are rendered',
      input: '[data-state]',
      output: ['loading', 'disabled'],
    },
  ])('$name', ({ input: selector, output: values }) => {
    // given / when
    const { root } = render();
    const section = root.querySelector('[data-section="button"]') as HTMLElement;
    const found = Array.from(section.querySelectorAll(selector)).map((el) =>
      el.getAttribute(selector.startsWith('[data-variant') ? 'data-variant' : 'data-state'),
    );
    // then
    for (const value of values) expect(found).toContain(value);
  });

  it.each([
    {
      name: 'given the catalogue, when it renders, then one text input is bound to a typed reactive control',
      input: '.sspc-catalog__field input',
      output: 1,
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const { page, root } = render();
    // then
    expect(page.field).toBeInstanceOf(FormControl);
    expect(root.querySelectorAll(input).length).toBe(output);
  });

  it.each([
    {
      name: 'given the catalogue, when it renders, then a scoped wrapper shows the opposite theme with its color-scheme',
      input: '[data-theme="dark"], [data-theme="light"]',
      output: 'theme',
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const { root } = render();
    const wrapper = root.querySelector(input) as HTMLElement | null;
    // then
    expect(wrapper).not.toBeNull();
    expect(wrapper?.style.colorScheme).toBe(wrapper?.dataset[output]);
  });

  it.each([
    {
      name: 'given the field is empty, when the shell asks, then no unsaved text is registered',
      input: '',
      output: false,
    },
    {
      name: 'given text is typed in the field, when the shell asks, then the shell sees unsaved text (A-004)',
      input: 'rascunho',
      output: true,
    },
  ])('$name', ({ input: typed, output: unsaved }) => {
    // given
    const { page } = render();
    // when
    page.field.setValue(typed);
    // then
    expect(TestBed.inject(UnsavedWork).hasUnsaved()).toBe(unsaved);
  });

  it.each([
    {
      name: 'given the form error section',
      input: { section: 'form-error', selector: 'sspc-form-error' },
      output: 4,
    },
    {
      name: 'given the text field section',
      input: { section: 'text-field', selector: 'sspc-text-field' },
      output: 12,
    },
  ])(
    'given the $name section, when the catalogue renders, then every state shows in both themes',
    ({ input: { section, selector }, output: count }) => {
      // given / when
      const { root } = render();
      // then
      const shown = root.querySelectorAll(`[data-section="${section}"] ${selector}`);
      expect(shown.length).toBe(count);
      const ids = Array.from(root.querySelectorAll('[id]'), (element) => element.id);
      expect(new Set(ids).size).toBe(ids.length);
    },
  );
});
