// Validation record policy (contracts/build-and-ci.md §Policy checks, SEC-010, research R-27, and
// the sign-in feature's quickstart §7). The records of the iPhone checks hold results only: no IP
// address, no local host name, no certificate fingerprint, no client address, no raw log line, no
// email and no credential. Each must keep its cleanup section.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const RECORDS = [
  'specs/001-installable-pwa-shell/validation.md',
  'specs/002-email-password-sign-in/validation.md',
];

const RULES = [
  { name: 'an IPv4 address', pattern: /\b\d{1,3}(?:\.\d{1,3}){3}\b/ },
  { name: 'an IPv6 address', pattern: /\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b|::[0-9a-f]{1,4}\b/i },
  { name: 'a local host name (.local, .lan or .home)', pattern: /\b[a-z0-9-]+\.(?:local|lan|home)\b/i },
  { name: 'a colon-separated fingerprint', pattern: /\b(?:[0-9a-f]{2}:){7,}[0-9a-f]{2}\b/i },
  { name: 'a 64-hex fingerprint', pattern: /\b[0-9a-f]{64}\b/i },
  { name: 'a JSON log line', pattern: /\{\s*"[^"]+"\s*:/ },
  { name: 'email-shaped text', pattern: /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/i },
  {
    name: 'a credential or header assignment',
    pattern:
      /\b(?:password|senha|(?:set-)?cookie|authorization|(?:access[_-]?|refresh[_-]?)?token)\s*[:=]\s*\S/i,
  },
  {
    // The second form is the shape of the API's session credential.
    name: 'a bearer value or a session credential',
    pattern: /\bbearer\s+[A-Z0-9._~+/=-]+|(?<![A-Z0-9_-])[A-Z0-9_-]{43}(?![A-Z0-9_-])/i,
  },
];

// Returns the findings for the record's text; an empty array passes.
export function checkValidationRecord(text) {
  const findings = [];
  text.split('\n').forEach((line, index) => {
    for (const rule of RULES) {
      if (rule.pattern.test(line)) findings.push(`line ${index + 1} holds ${rule.name}`);
    }
  });
  if (!/^## Cleanup/m.test(text)) findings.push('the cleanup section (SEC-010) is missing');
  return findings;
}

function main() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  let failed = false;
  for (const record of RECORDS) {
    if (!existsSync(`${root}${record}`)) {
      console.log(`validation-record: ${record} is not present yet`);
      continue;
    }
    const findings = checkValidationRecord(readFileSync(`${root}${record}`, 'utf8'));
    for (const finding of findings) console.error(`validation-record: ${record}: ${finding}`);
    if (findings.length > 0) failed = true;
    else console.log(`validation-record: ${record} passes the policy`);
  }
  if (failed) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
