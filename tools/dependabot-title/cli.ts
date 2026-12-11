import { shortenDependabotTitle } from "./shorten";

// Prints the shortened form of PR_TITLE (from the environment, never from an
// argument the shell could expand).
const title = process.env.PR_TITLE;
if (title === undefined) {
  console.error("PR_TITLE is not set.");
  process.exit(1);
}
process.stdout.write(`${shortenDependabotTitle(title)}\n`);
