#!/usr/bin/env node

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KIT = join(ROOT, "cursor-team-kit");
// Outside cursor-team-kit/ so Cursor, which copies the whole plugin folder, does not install this tree too.
const OUT = join(ROOT, "harness", "cursor-team-kit");
const TREE = "copilot";
const COMMAND = "node scripts/generate-cursor-team-kit-copilot.mjs";
const SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
// Agent Plugins 1.0 allows only these top-level fields and no path fields, so displayName, logo, category, tags, skills, agents, and rules stay out.
const MANIFEST_FIELDS = ["name", "version", "description", "author", "homepage", "repository", "license", "keywords"];
// The model line holds a Cursor slug, and is_background is Cursor-only.
const STRIP_AGENT_FIELDS = /^(?:model|is_background):.*\n/gm;
const README = `# cursor-team-kit harness tree

\`${TREE}/\` is generated from \`cursor-team-kit/\` by \`scripts/generate-cursor-team-kit-copilot.mjs\`. Do not edit it by hand.

GitHub Copilot installs \`${TREE}/\` from \`.github/plugin/marketplace.json\`. The tree has the kit's skills, README, and LICENSE, and a \`plugin.json\` in the Agent Plugins 1.0 format. Copilot reads plugin agents from \`com.github.copilot/agents/\` and plugin rules from \`com.github.copilot/rules/\`, so the kit's agents and rules go there. The tree leaves out \`.cursor-plugin/\` and \`assets/\`.

The script replaces Cursor-only text with GitHub Copilot text from a fixed table. It fails when a table entry does not find its source text exactly once, so a change to the kit cannot silently skip a replacement.

After editing \`cursor-team-kit/\`, run \`${COMMAND}\` from the repository root and commit the result.
`;

// Each kit path goes to one tree path, or to null when Copilot has no use for it. A path with no row fails, so a new kit component gets a decision.
const LAYOUT = [
  { re: /^skills\//, to: (path) => path },
  { re: /^(?:README\.md|LICENSE)$/, to: (path) => path },
  // Agent Plugins 1.0 makes Copilot read custom agents only from here.
  { re: /^agents\/([^/]+)\.md$/, to: (path, name) => `com.github.copilot/agents/${name}.agent.md`, edit: stripAgentFields },
  // Copilot CLI 1.0.124 loads alwaysApply .mdc files from here, so the rules keep their extension and frontmatter.
  { re: /^rules\/([^/]+\.mdc)$/, to: (path, name) => `com.github.copilot/rules/${name}` },
  { re: /^(?:\.cursor-plugin|assets)\//, to: () => null },
];

// Exact replacements in kit files, keyed by kit path. Each `from` must occur exactly once.
const SUBSTITUTIONS = [
  {
    file: "agents/thermo-nuclear-code-quality-review.md",
    from: "Invoked via Task after a parent gathers diff and file contents.",
    to: "Invoked via the `task` tool after a parent gathers diff and file contents.",
  },
  {
    file: "agents/thermo-nuclear-code-quality-review.md",
    from: "You are a **Task subagent**.",
    to: "You are a **subagent** that the `task` tool started.",
  },
  {
    file: "agents/thermo-nuclear-code-quality-review.md",
    from: "1. Load the `thermo-nuclear-code-quality-review` skill (shipped in the cursor-team-kit plugin) and treat its `SKILL.md` as",
    to:
      "1. Read the `thermo-nuclear-code-quality-review` skill (shipped in the cursor-team-kit plugin). " +
      "The `skill` tool does not list it, so `view` the file that matches `**/cursor-team-kit/skills/thermo-nuclear-code-quality-review/SKILL.md` " +
      "under `~/.copilot/installed-plugins/`, or under `$COPILOT_HOME/installed-plugins/` when `COPILOT_HOME` is set. Treat that `SKILL.md` as",
  },
  {
    file: "agents/thermo-nuclear-code-quality-review.md",
    from:
      'in **one** message, run two `Task` calls in parallel — `subagent_type: "shell"` and `subagent_type: "explore"` — ' +
      "to collect `git diff <base>...HEAD` output and full contents of changed files (default base `main`). " +
      'Then invoke this agent with `subagent_type: "thermo-nuclear-code-quality-review"`',
    to:
      "run `git diff <base>...HEAD` with the `bash` tool and read the full contents of the changed files with `view` (default base `main`). " +
      'For many changed files, a `task` call with `agent_type: "explore"` can collect the contents. ' +
      'Then call the `task` tool with `agent_type: "cursor-team-kit:thermo-nuclear-code-quality-review"`',
  },
  {
    file: "skills/pr-review-canvas/SKILL.md",
    from: "then navigate the in-app browser to `http://127.0.0.1:8432/pr-review-{number}.html`.",
    to:
      "then open `http://127.0.0.1:8432/pr-review-{number}.html`. " +
      'In the GitHub Copilot app, open it in the `browser` canvas: call `open_canvas` with `canvasId: "browser"` and the URL in `input.url`. ' +
      "In Copilot CLI, print the URL for the user to open.",
  },
  {
    file: "skills/workflow-from-chats/SKILL.md",
    from: "from recent Cursor chats",
    to: "from recent GitHub Copilot sessions",
  },
  {
    file: "skills/workflow-from-chats/SKILL.md",
    from: "- Read parent transcripts and relevant subagent transcripts.",
    to:
      "- Read parent transcripts and relevant subagent transcripts. " +
      "In GitHub Copilot, query past sessions with the `session_store_sql` tool (tables `sessions` and `turns`) when it is available. " +
      "Otherwise read `~/.copilot/session-state/<session-id>/events.jsonl`, or the same path under `$COPILOT_HOME` when `COPILOT_HOME` is set.",
  },
  {
    file: "skills/workflow-from-chats/SKILL.md",
    from: "- Rule: general behavior that should apply broadly.",
    to:
      "- Rule: general behavior that should apply broadly. " +
      "In GitHub Copilot, write it to `.github/copilot-instructions.md` or `AGENTS.md`. " +
      "When it applies only to some files, write `.github/instructions/<name>.instructions.md` with an `applyTo` glob.",
  },
  {
    file: "README.md",
    from: "## Installation\n\n```bash\n/add-plugin cursor-team-kit\n```\n\n## GitHub Copilot\n\n",
    to: "## Installation\n\n",
  },
  {
    file: "README.md",
    from: "Task subagent that runs",
    to: "Subagent for the `task` tool that runs",
  },
];

function stripAgentFields(text) {
  return text.replace(/^---\n[\s\S]*?\n---\n/, (frontmatter) => frontmatter.replace(STRIP_AGENT_FIELDS, ""));
}

function walk(dir) {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      if (name === ".DS_Store" || name === "node_modules") return [];
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

function file(path) {
  return { bytes: readFileSync(path), executable: (statSync(path).mode & 0o111) !== 0 };
}

const problems = [];
const kit = new Map(walk(KIT).map((path) => [relative(KIT, path), file(path)]));

for (const { file: path, from, to } of SUBSTITUTIONS) {
  const entry = kit.get(path);
  const text = entry?.bytes.toString("utf8") ?? "";
  const count = text.split(from).length - 1;
  if (count !== 1) {
    problems.push(`cursor-team-kit/${path} has ${count} copies of ${JSON.stringify(from)}, not 1`);
    continue;
  }
  entry.bytes = Buffer.from(text.replace(from, () => to));
}

const tree = new Map();
for (const [path, entry] of kit) {
  const row = LAYOUT.find(({ re }) => re.test(path));
  if (!row) {
    problems.push(`cursor-team-kit/${path} has no row in LAYOUT`);
    continue;
  }
  const target = row.to(path, path.match(row.re)[1]);
  if (target === null) continue;
  if (row.edit) entry.bytes = Buffer.from(row.edit(entry.bytes.toString("utf8")));
  tree.set(target, entry);
}

const cursorManifest = JSON.parse(kit.get(".cursor-plugin/plugin.json").bytes.toString("utf8"));
const manifest = { $schema: SCHEMA, ...Object.fromEntries(MANIFEST_FIELDS.filter((key) => key in cursorManifest).map((key) => [key, cursorManifest[key]])) };
tree.set("plugin.json", { bytes: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`), executable: false });

for (const problem of problems) console.log(`FAIL ${problem}`);
if (problems.length > 0) process.exit(1);

const rendered = new Map([["harness/cursor-team-kit/README.md", { bytes: Buffer.from(README), executable: false }]]);
for (const [path, entry] of tree) rendered.set(`harness/cursor-team-kit/${TREE}/${path}`, entry);

if (process.argv.includes("--check")) {
  const onDisk = new Map(existsSync(OUT) ? walk(OUT).map((path) => [relative(ROOT, path), file(path)]) : []);
  const drifted = [...new Set([...rendered.keys(), ...onDisk.keys()])].sort().filter((path) => {
    const [want, have] = [rendered.get(path), onDisk.get(path)];
    return !want || !have || !want.bytes.equals(have.bytes) || want.executable !== have.executable;
  });
  for (const path of drifted.slice(0, 20)) console.log(path);
  if (drifted.length > 0) {
    console.log(`harness/cursor-team-kit is out of date. Run \`${COMMAND}\` and commit the result.`);
    process.exit(1);
  }
  console.log("harness/cursor-team-kit is up to date.");
} else {
  rmSync(OUT, { recursive: true, force: true });
  for (const [path, { bytes, executable }] of rendered) {
    mkdirSync(dirname(join(ROOT, path)), { recursive: true });
    writeFileSync(join(ROOT, path), bytes);
    chmodSync(join(ROOT, path), executable ? 0o755 : 0o644);
  }
  const count = (prefix) => [...tree.keys()].filter((path) => path.startsWith(prefix)).length;
  const skills = new Set([...tree.keys()].filter((path) => path.startsWith("skills/")).map((path) => path.split("/")[1])).size;
  console.log(`${skills} skills, ${count("com.github.copilot/agents/")} agents, ${count("com.github.copilot/rules/")} rules, ${SUBSTITUTIONS.length} substitutions`);
}
