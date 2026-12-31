// Table-driven spec for appVersionHeader (FR-043, research D-04).
import { appVersionHeader } from './app-version-header';

describe('appVersionHeader', () => {
  it.each([
    { name: 'given a development build', input: '0.0.0+dev', output: '0.0.0' },
    { name: 'given build metadata', input: '1.2.3+rc.1', output: '1.2.3' },
    { name: 'given a pre-release', input: '1.2.3-rc.1', output: '1.2.3' },
    { name: 'given leading zeros', input: '01.2.3', output: '1.2.3' },
    { name: 'given a v prefix', input: 'v1.2.3', output: '0.0.0' },
    { name: 'given two parts only', input: '1.2', output: '0.0.0' },
    { name: 'given an empty string', input: '', output: '0.0.0' },
    { name: 'given text with no version', input: 'garbage', output: '0.0.0' },
    { name: 'given trailing text', input: '1.2.3garbage', output: '0.0.0' },
    { name: 'given a fourth part', input: '1.2.3.4', output: '0.0.0' },
    { name: 'given an empty suffix', input: '1.2.3-', output: '0.0.0' },
    { name: 'given an empty pre-release identifier', input: '1.2.3-rc..1', output: '0.0.0' },
    { name: 'given a build of one dot', input: '1.2.3+.', output: '0.0.0' },
    { name: 'given a trailing dot', input: '1.2.3-rc.', output: '0.0.0' },
    { name: 'given hyphenated identifiers', input: '1.2.3-rc-1.x+sha.a-b', output: '1.2.3' },
    { name: 'given a space in the suffix', input: '1.2.3+a b', output: '0.0.0' },
    { name: 'given a release candidate with build data', input: '2.0.0-rc.10+sha.5', output: '2.0.0' },
    {
      name: 'given a very large part',
      input: '1000000000000000000000.0.1',
      output: '1000000000000000000000.0.1',
    },
  ])('$name, when the header is built, then the header is $output', ({ input, output }) => {
    // given / when
    const header = appVersionHeader(input);
    // then
    expect(header).toBe(output);
  });
});
