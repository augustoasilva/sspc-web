// The `X-App-Version` value (FR-043, research D-04): the API reads only a numeric
// MAJOR.MINOR.PATCH, so pre-release and build suffixes are dropped. Anything else after the
// three numbers makes the version unreadable.
const IDENTIFIERS = '[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*';
const VERSION = new RegExp(
  `^(\\d+)\\.(\\d+)\\.(\\d+)(?:-${IDENTIFIERS})?(?:\\+${IDENTIFIERS})?$`,
);

export function appVersionHeader(version: string): string {
  const match = VERSION.exec(version);
  // Kept as digits: a number would print a large part with an exponent.
  return match ? match.slice(1).map((part) => part.replace(/^0+(?=\d)/, '')).join('.') : '0.0.0';
}
