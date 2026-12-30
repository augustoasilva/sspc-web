// The `X-App-Version` value (FR-043, research D-04): the API reads only a numeric
// MAJOR.MINOR.PATCH, so pre-release and build suffixes are dropped.
const NUMERIC_CORE = /^(\d+)\.(\d+)\.(\d+)/;

export function appVersionHeader(version: string): string {
  const match = NUMERIC_CORE.exec(version);
  return match ? match.slice(1).map(Number).join('.') : '0.0.0';
}
