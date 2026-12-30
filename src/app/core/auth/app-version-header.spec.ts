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
  ])('$name, then the header is $output', ({ input, output }) => {
    // given / when
    const header = appVersionHeader(input);
    // then
    expect(header).toBe(output);
  });
});
