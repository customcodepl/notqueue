// Dependabot writes PR titles it can't be told how to shape, and some pass
// the 72-character header limit (commitlint, CLAUDE.md "Commits"). The PR
// title check shortens them before linting, so the squash commit still
// follows the rule: first it drops where the update applies, then the old
// version.

export const MAX_HEADER_LENGTH = 72;

const STEPS: readonly ((title: string) => string)[] = [
  // "… in the npm_and_yarn group across 1 directory"
  (title) =>
    title.replace(/ in the \S+ group across \d+ director(?:y|ies)/, ""),
  // "… in /.github/actions/setup"
  (title) => title.replace(/ in \/\S*$/, ""),
  // "bump x from 1.0.0 to 1.0.1" → "bump x to 1.0.1"
  (title) => title.replace(/ from \S+ to (\S+)/, " to $1"),
];

/** The title, shortened only as far as needed to fit the limit. */
export function shortenDependabotTitle(title: string): string {
  let shortened = title.trim();
  for (const step of STEPS) {
    if (shortened.length <= MAX_HEADER_LENGTH) break;
    shortened = step(shortened);
  }
  return shortened;
}
