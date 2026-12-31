// The glob rules of the Angular service worker, as `globToRegex`, `globListToMatcher` and
// `processNavigationUrls` in @angular/service-worker/fesm2022/config.mjs apply them.

export function globToRegex(glob) {
  const segments = glob.split('/');
  return segments
    .map((segment, index) => {
      const last = index === segments.length - 1;
      // `**` before the end stands for any number of segments, at the end for the rest.
      if (segment === '**') return last ? '.*' : '(?:.+\\/)?';
      const source = segment
        .replace(/\./g, '\\.')
        .replace(/\+/g, '\\+')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]');
      return last ? source : `${source}\\/`;
    })
    .join('');
}

// Whether the whole URL matches one pattern.
export function matches(glob, url) {
  return new RegExp(`^${globToRegex(glob)}$`).test(url);
}

// A `files` list, applied in order: a `!` entry removes only what came before it.
export function matchesList(globs, url) {
  return globs.reduce(
    (found, glob) =>
      glob.startsWith('!') ? found && !matches(glob.slice(1), url) : found || matches(glob, url),
    false,
  );
}

// `navigationUrls`: a positive entry and no negative one, wherever each stands.
export function isNavigable(globs, url) {
  const negated = (glob) => glob.startsWith('!');
  return (
    globs.some((glob) => !negated(glob) && matches(glob, url)) &&
    !globs.some((glob) => negated(glob) && matches(glob.slice(1), url))
  );
}
