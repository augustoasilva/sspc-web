// Table-driven tests for the validation record policy (T110, SEC-010). Each bad line is one rule.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RECORDS, checkValidationRecord } from './validation-record.mjs';

const CLEAN = ['## Results', '', '| Check | Result |', '|---|---|', '| Version | pass (0.0.4+dev) |', '', '## Cleanup (SEC-010)', '', '| Item | Done |', '|---|---|', '| Stack stopped | yes |'].join('\n');

describe('validation record policy', () => {
  it.each([
    { name: 'given a clean record, then no finding is reported', text: CLEAN, expected: null },
    { name: 'given an IPv4 address, then it is named', text: CLEAN.replace('0.0.4+dev', 'reached 192.168.100.11'), expected: 'an IPv4 address' },
    { name: 'given an IPv6 address, then it is named', text: CLEAN + '\nclient fe80:0:0:0:1ff:fe23:4567:890a', expected: 'an IPv6 address' },
    { name: 'given a .local host name, then it is named', text: CLEAN + '\nopened the phone-name.local host', expected: 'a local host name' },
    { name: 'given a colon-separated fingerprint, then it is named', text: CLEAN + '\nfingerprint 3A:7F:00:11:22:33:44:55:66:77', expected: 'a colon-separated fingerprint' },
    { name: 'given a 64-hex fingerprint, then it is named', text: CLEAN + '\n' + 'a'.repeat(64), expected: 'a 64-hex fingerprint' },
    { name: 'given a JSON log line, then it is named', text: CLEAN + '\n{"level":"error","msg":"x"}', expected: 'a JSON log line' },
    { name: 'given no cleanup section, then it is named', text: CLEAN.replace('## Cleanup (SEC-010)', '## Notes'), expected: 'the cleanup section (SEC-010) is missing' },
    { name: 'given a time and a version, then no address is reported', text: CLEAN + '\nmeasured at 12:30:05 on 0.0.4+dev', expected: null },
  ])('$name', ({ text, expected }) => {
    // given / when
    const findings = checkValidationRecord(text);
    // then
    if (expected === null) expect(findings).toEqual([]);
    else expect(findings.some((finding) => finding.includes(expected))).toBe(true);
  });
});

// Quickstart §7 of the sign-in feature. Every value below is synthetic.
const SESSION_SHAPE = 'A1b2-C3d4_'.repeat(5).slice(0, 43);

describe('validation record policy: credentials', () => {
  const EMAIL = 'email-shaped text';
  const ASSIGNMENT = 'a credential or header assignment';
  const BEARER = 'a bearer value or a session credential';

  it.each([
    { name: 'an email', input: 'signed in as nome@example.com', output: EMAIL },
    { name: 'an email in capitals', input: 'NOME+1@EXAMPLE.CO', output: EMAIL },
    { name: 'a password', input: 'password: synthetic', output: ASSIGNMENT },
    { name: 'a senha', input: 'SENHA = synthetic', output: ASSIGNMENT },
    { name: 'a cookie', input: 'Cookie: a=b', output: ASSIGNMENT },
    { name: 'a set-cookie header', input: 'set-cookie:a=b', output: ASSIGNMENT },
    { name: 'an authorization header', input: 'Authorization: synthetic', output: ASSIGNMENT },
    { name: 'a token', input: 'token=synthetic', output: ASSIGNMENT },
    { name: 'an access token', input: 'access_token: synthetic', output: ASSIGNMENT },
    { name: 'a refresh token', input: 'Refresh-Token = synthetic', output: ASSIGNMENT },
    { name: 'a bearer value', input: 'sent Bearer abc.def-123', output: BEARER },
    { name: 'a session value alone', input: SESSION_SHAPE, output: BEARER },
    { name: 'a session value in a cell', input: `| ${SESSION_SHAPE} |`, output: BEARER },
  ])('given $name, then its line and rule are reported without the value', ({ input, output }) => {
    // given
    const text = `${CLEAN}\n${input}`;
    // when
    const findings = checkValidationRecord(text);
    // then
    expect(findings).toEqual([`line ${text.split('\n').length} holds ${output}`]);
  });

  it.each([
    { name: 'the words without a value', input: 'no password, cookie, token or real email' },
    { name: 'a 42-character value', input: SESSION_SHAPE.slice(1) },
    { name: 'a 44-character value', input: `${SESSION_SHAPE}x` },
    { name: 'a result note', input: '| Cookie cleared | pass |' },
  ])('given $name, then nothing is reported', ({ input }) => {
    // given / when / then
    expect(checkValidationRecord(`${CLEAN}\n${input}`)).toEqual([]);
  });

  it('given the records, then both features are checked', () => {
    // given / when / then
    expect(RECORDS).toEqual([
      'specs/001-installable-pwa-shell/validation.md',
      'specs/002-email-password-sign-in/validation.md',
    ]);
  });

  it.each(RECORDS)('given %s as committed, then it passes', (record) => {
    // given
    const text = readFileSync(fileURLToPath(new URL(`../../${record}`, import.meta.url)), 'utf8');
    // when / then
    expect(checkValidationRecord(text)).toEqual([]);
  });
});
