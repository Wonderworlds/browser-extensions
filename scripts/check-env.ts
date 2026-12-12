/**
 * preinstall guard: this monorepo must be installed with Bun >= 1.4.4,
 * and Node (used by some tooling such as Storybook) must be >= 24.
 */
const MIN_BUN = "1.4.4";
const MIN_NODE_MAJOR = 24;

const fail = (message: string): never => {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
};

const agent = process.env["npm_config_user_agent"] ?? "";
if (!agent.startsWith("bun/")) {
  fail(
    `Use Bun to install dependencies ("bun install"), not ${agent.split(" ")[0] || "this tool"}.`,
  );
}

if (Bun.semver.order(Bun.version, MIN_BUN) < 0) {
  fail(`Bun ${MIN_BUN}+ is required (found ${Bun.version}). Run "bun upgrade".`);
}

const node = await Bun.$`node --version`.nothrow().quiet();
if (node.exitCode === 0) {
  const major = Number(node.stdout.toString().trim().replace(/^v/, "").split(".")[0]);
  if (major < MIN_NODE_MAJOR) {
    fail(`Node ${MIN_NODE_MAJOR}+ is required (found ${node.stdout.toString().trim()}).`);
  }
}
