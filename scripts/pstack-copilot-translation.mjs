// Rewrites the Cursor names in pstack's Markdown into GitHub Copilot names at build time.
// generate-pstack-harness-trees.mjs runs it on the Copilot tree. Every rule must still match upstream text, so an upstream edit fails the build instead of shipping stale prose.

import { posix } from "node:path";

const EFFORTS = "low|medium|high|xhigh|max";
const MODEL_SLUG = new RegExp(`\\b(?:claude-[a-z]+-\\d+-\\d+-(?:${EFFORTS})(?:-fast)?|gemini-4-neon-(?:${EFFORTS}))\\b`, "g");

export class TranslationError extends Error {
  constructor(problems, texts) {
    super(problems.join("\n"));
    this.name = "TranslationError";
    this.problems = problems;
    this.texts = texts;
  }
}

// Gemini 4 Neon stops at xhigh. GitHub Copilot has no Fable model or fast variant, so Fable runs on Gemini 4 Neon and `-fast` drops.
export function copilotModel(slug) {
  const gemini = (effort) => `gemini-4-neon ${effort === "max" ? "xhigh" : effort}`;
  let match = new RegExp(`^claude-fable-\\d+-\\d+-(${EFFORTS})(?:-fast)?$`).exec(slug);
  if (match) return gemini(match[1]);
  match = new RegExp(`^gemini-4-neon-(${EFFORTS})$`).exec(slug);
  if (match) return gemini(match[1]);
  match = new RegExp(`^claude-([a-z]+)-(\\d+)-(\\d+)-(${EFFORTS})(?:-fast)?$`).exec(slug);
  if (match) return `claude-${match[1]}-${match[2]}.${match[3]} ${match[4]}`;
  return undefined;
}

// A string `find` matches literally and its `replace` is inserted literally. A RegExp `find` must be global, and a string `replace` expands `$1`.
export function applyRule(text, find, replace) {
  if (typeof find === "string") {
    const parts = text.split(find);
    return { text: parts.join(typeof replace === "function" ? replace(find) : replace), count: parts.length - 1 };
  }
  if (!find.global) throw new Error(`rule pattern ${find} needs the g flag`);
  return { text: text.replace(find, replace), count: [...text.matchAll(find)].length };
}

export function copilotScope(path) {
  if (!path.endsWith(".md")) return undefined;
  if (path.startsWith("skills/") || /^agents\/[^/]+\.md$/.test(path) || /^com\.github\.copilot\/agents\/[^/]+\.agent\.md$/.test(path)) {
    return "full";
  }
  if (path.startsWith("docs/guide/") || path === "README.md") return "tokens";
  return undefined;
}

export const TOKEN_RULES = [
  {
    name: "subagent-type-pstack-agent",
    pattern: /`subagent_type: "(poteto-agent|comment-sicko)"`/g,
    replace: (_, name) => `\`agent_type: "pstack:${name}"\``,
  },
  { name: "subagent-type", pattern: /\bsubagent_type\b/g, replace: "agent_type" },
  { name: "general-purpose", pattern: /\bgeneralPurpose\b/g, replace: "general-purpose" },
  // The README already says that `poteto-agent` is `pstack:poteto-agent`.
  { name: "pstack-agent-name", pattern: /`(poteto-agent|comment-sicko)`(?! is `pstack:)/g, replace: (_, name) => `\`pstack:${name}\`` },
  { name: "task-tool", pattern: /`Task`|\bTask(?= (?:tool|subagents?|calls?|spawns?)\b)/g, replace: "`task`" },
  { name: "ask-user", pattern: /`AskQuestion`|\bAskQuestion\b/g, replace: "`ask_user`" },
  {
    name: "phase-todos",
    pattern: /Open a todolist with one entry per phase( \([^)]*\))? before launching anything\./g,
    replace: (_, phases = "") =>
      `Before launching anything, insert one row per phase${phases} into the \`todos\` table with the \`sql\` tool. Update each row's \`status\` as you go.`,
  },
  { name: "run-in-background", pattern: /`run_in_background: true`/g, replace: '`mode: "background"`' },
  { name: "model-slug", pattern: MODEL_SLUG, replace: (slug) => copilotModel(slug) },
  { name: "slug-to-model", pattern: /\b(rejects a|valid|real|detected|old) slug(s?)\b/g, replace: "$1 model$2" },
  {
    name: "models-rule-path",
    pattern: /`~\/\.cursor\/rules\/pstack-models\.mdc`/g,
    replace: "the `pstack-models` block of `~/.copilot/copilot-instructions.md`",
  },
  { name: "rules-glob", pattern: /`\.cursor\/rules\/\*\*`/g, replace: "`.github/copilot-instructions.md`, `.github/instructions/**`" },
  { name: "skills-dir", pattern: /(~\/)?\.cursor\/skills\b/g, replace: (_, home) => (home ? "~/.copilot/skills" : ".github/skills") },
  { name: "plugins-dir", pattern: /~\/\.cursor\/plugins\//g, replace: "~/.copilot/installed-plugins/" },
  { name: "plugin-manifest", pattern: /\.cursor-plugin\/plugin\.json/g, replace: "plugin.json" },
  { name: "plugin-cache", pattern: /`plugins\/cache\/`/g, replace: "`~/.copilot/installed-plugins/`" },
];

const CHILD_SESSION =
  "In the Desktop App, call `create_session` with a `kickoff` that holds the brief, `model`, and `reasoning_effort`, and add `execution_location: \"cloud\"` only when the work needs a remote machine. " +
  "In the CLI, run `git worktree add <path> <branch>`, then spawn a `task` agent with `mode: \"background\"` and that path in its brief, and tell it to work only there.";

const SESSION_FOLDERS =
  "Each session's transcript is `~/.copilot/session-state/<session-id>/events.jsonl`, and a session belongs to this workspace when its folder's `workspace.yaml` has this workspace as `cwd`.";

export const ANCHORED_RULES = [
  {
    name: "agent-owner",
    file: "agents/poteto-agent.md",
    find: "owns the playbook, the todo list, and every Task spawn.",
    replace: "owns the playbook, the `todos` table, and every `task` spawn.",
  },
  {
    name: "arena-families",
    file: "skills/arena/SKILL.md",
    find: "Families go by prefix, and the longest match wins: `claude-fable-*`, `claude-*`, and `gemini-*`, after dropping a leading `cursor-`. Any other slug's family is its text before the first hyphen.",
    replace: "A model's family is its text before the first hyphen, such as `claude` or `gemini`.",
  },
  {
    name: "arena-judge-agent",
    file: "skills/arena/SKILL.md",
    find: "spawn one readonly judge from",
    replace: 'spawn one judge with `agent_type: "explore"` from',
  },
  {
    name: "arena-judge-vendor",
    file: "skills/arena/SKILL.md",
    find: "The judge is never from the parent's vendor, and Fable counts as Claude for that check, so use the first entry from another vendor.",
    replace: "The judge is never from the parent's vendor, so use the first entry from another vendor.",
  },
  {
    name: "automate-me-description",
    file: "skills/automate-me/SKILL.md",
    find: "via create-skill + unslop",
    replace: "in the Agent Skills format with unslop",
  },
  {
    name: "automate-me-parts",
    file: "skills/automate-me/SKILL.md",
    find: "This skill orchestrates three others: an inline mining pass (see step 1), Cursor's built-in `create-skill` (authoring),",
    replace: "This skill orchestrates three parts: an inline mining pass (see step 1), authoring in the Agent Skills format,",
  },
  {
    name: "automate-me-transcripts",
    file: "skills/automate-me/SKILL.md",
    find: "The system prompt names the workspace's `agent-transcripts/` directory. Use only that path. Don't glob across `~/.cursor/projects/*/`.",
    replace: `${SESSION_FOLDERS} Use only this workspace's sessions. Don't read every folder under \`~/.copilot/session-state/\`.`,
  },
  {
    name: "automate-me-author",
    file: "skills/automate-me/SKILL.md",
    find: "Use Cursor's built-in `create-skill` skill to author the skill. Placement:",
    replace:
      "Write the skill as a `SKILL.md` in the Agent Skills format: YAML frontmatter with a `name` that matches its folder and a `description`, then the body. Placement:",
  },
  {
    name: "automate-me-yaml",
    file: "skills/automate-me/SKILL.md",
    find: "follow `create-skill`'s YAML rules.",
    replace: "follow the Agent Skills YAML rules.",
  },
  {
    name: "automate-me-unslop",
    file: "skills/automate-me/SKILL.md",
    find: "Apply the **unslop** skill and `create-skill`'s writing guidelines to every line.",
    replace: "Apply the **unslop** skill to every line.",
  },
  {
    name: "automate-me-benchmark",
    file: "skills/automate-me/SKILL.md",
    find: "A `create-skill`-style test/iterate benchmark loop",
    replace: "A test/iterate benchmark loop",
  },
  {
    name: "automate-me-task-skill",
    file: "skills/automate-me/SKILL.md",
    find: "`create-skill` alone, no mining required.",
    replace: "write it in the Agent Skills format directly, no mining required.",
  },
  {
    name: "figure-it-out-todos",
    file: "skills/figure-it-out/SKILL.md",
    find: "Open a todolist whose first item is to read the Principles section of the **poteto-mode** skill. Then add the phases below as todos.",
    replace:
      "Insert rows into the `todos` table with the `sql` tool. The first row is to read the Principles section of the **poteto-mode** skill. Then add the phases below as rows, and update each row's `status` as you go.",
  },
  {
    name: "figure-it-out-steps",
    file: "skills/figure-it-out/SKILL.md",
    find: "Add its steps to the todolist as concrete items between the Phase C and Phase D entries.",
    replace: "Add its steps to the `todos` table as concrete rows between the Phase C and Phase D rows.",
  },
  {
    name: "how-explorer",
    file: "skills/how/SKILL.md",
    find: "Spawn one Task subagent with `subagent_type: generalPurpose` and `readonly: true` that explores",
    replace: 'Spawn one `task` subagent with `agent_type: "explore"` that explores',
  },
  {
    name: "poteto-help-mode",
    file: "skills/poteto-help/SKILL.md",
    find: "and mention once that a Custom Mode keeps it on.",
    replace: "and mention once that starting each task with `/poteto-mode` keeps it on.",
  },
  {
    name: "poteto-help-models-rule",
    file: "skills/poteto-help/SKILL.md",
    find: "- No `~/.cursor/rules/pstack-models.mdc` means",
    replace: "- No `pstack-models` block in `~/.copilot/copilot-instructions.md` means",
  },
  {
    name: "poteto-help-install",
    file: "skills/poteto-help/SKILL.md",
    find: "1. Install with `/add-plugin pstack` in chat, or from Customize in the sidebar.",
    replace:
      "1. Install with `copilot plugin marketplace add cursor/plugins`, then `copilot plugin install pstack@cursor-plugins`, in the CLI, or from **Customize** in the GitHub Copilot app.",
  },
  {
    name: "poteto-help-harnesses",
    file: "skills/poteto-help/SKILL.md",
    find: /^pstack is built for Cursor, and it also installs in Claude Code[^\n]*\n\nIn GitHub Copilot, it installs with[^\n]*\n\nOther tools can read the skills, because they use the Agent Skills format\. But most workflow skills, including `\/poteto-mode`, `\/how`, and `\/teach`, spawn Cursor subagents, some with per-role models, and Custom Modes and `\/loop` are Cursor features, so those parts may not work there\.$/gm,
    replace:
      "This copy of pstack is built for GitHub Copilot, in the CLI and the GitHub Copilot app. Its skills use Copilot's tool names, commands keep their names, and agents take a `pstack:` prefix. A step that Copilot cannot run is skipped with a one-line note. The [GitHub Copilot adapter](../../docs/harness/copilot.md) records how each original name maps to Copilot.\n\n" +
      "Other tools can read the skills, because they use the Agent Skills format. But most workflow skills, including `/poteto-mode`, `/how`, and `/teach`, spawn subagents with `task`, some with per-role models, so those parts may not work there.",
  },
  {
    name: "poteto-help-setup-writes",
    file: "skills/poteto-help/SKILL.md",
    find: "and writes a rule. The rule applies to new chats.",
    replace: "and writes a block in `~/.copilot/copilot-instructions.md`. The block applies to new chats.",
  },
  {
    name: "poteto-help-todos",
    file: "skills/poteto-help/SKILL.md",
    find: "copies the playbook's steps into the todo list,",
    replace: "copies the playbook's steps into the `todos` table,",
  },
  {
    name: "poteto-help-stays-on",
    file: "skills/poteto-help/SKILL.md",
    find: /^- Option\+Enter on Mac or Alt\+Enter on Windows[^\n]*\n- Cursor's docs list Custom Modes[^\n]*\n\nLink \[Cursor's skills docs\]\(https:\/\/cursor\.com\/docs\/skills\) when this comes up\. /gm,
    replace: "- To keep it on, start each new task with `/poteto-mode`.\n\n",
  },
  {
    name: "poteto-help-swarm-row",
    file: "skills/poteto-help/SKILL.md",
    find: "or race workers, as cloud agents |",
    replace: "or race workers, each in its own worktree |",
  },
  {
    name: "poteto-help-builtins",
    file: "skills/poteto-help/SKILL.md",
    find: "- `/loop` and `/create-skill` are Cursor built-ins.\n",
    replace: "",
  },
  {
    name: "poteto-help-own-skill",
    file: "skills/poteto-help/SKILL.md",
    find: "can start Cursor's own skill for the same job instead.",
    replace: "can start another installed skill for the same job instead.",
  },
  {
    name: "poteto-help-plan-mode",
    file: "skills/poteto-help/SKILL.md",
    find: "Cursor's Plan Mode works alongside it.",
    replace: "Copilot's plan mode works alongside it.",
  },
  {
    name: "poteto-help-symptom-mode",
    file: "skills/poteto-help/SKILL.md",
    find: "It was started with Enter. Start it as a Custom Mode, or start each task with `/poteto-mode`.",
    replace: "It was started on one message. Start each task with `/poteto-mode`.",
  },
  {
    name: "poteto-help-symptom-new-chat",
    file: "skills/poteto-help/SKILL.md",
    find: "| The rule from `/setup-pstack` applies to new chats. Start one. |",
    replace: "| The block from `/setup-pstack` applies to new chats. Start one, with `/new` in the CLI. |",
  },
  {
    name: "poteto-help-symptom-worktrees",
    file: "skills/poteto-help/SKILL.md",
    find: "Give each agent its own worktree, or run them as cloud agents, which each get their own machine.",
    replace: "Give each agent its own worktree. In the GitHub Copilot app, a child session from `create_session` gets one.",
  },
  {
    name: "poteto-help-symptom-loop",
    file: "skills/poteto-help/SKILL.md",
    find: "`/loop` needs a check that can pass or fail, not a duration.",
    replace: "An unattended run needs a check that can pass or fail, not a duration.",
  },
  {
    name: "poteto-help-prompting-loop",
    file: "skills/poteto-help/references/prompting.md",
    find: "and give `/loop` that predicate.",
    replace: "and make that predicate the run's stop condition.",
  },
  {
    name: "poteto-help-recipe-loop",
    file: "skills/poteto-help/references/recipes.md",
    find: "/loop until done.",
    replace: "keep going until done.",
  },
  {
    name: "poteto-mode-babysit",
    file: "skills/poteto-mode/SKILL.md",
    find: "the **Babysit** playbook, not Cursor's built-in babysit skill.",
    replace: "the **Babysit** playbook.",
  },
  {
    name: "poteto-mode-defaults",
    file: "skills/poteto-mode/SKILL.md",
    find: "**Defaults for every `Task` call.** `run_in_background: true`, agent mode (readonly strips MCP), file pointers not inlined context, and an explicit model per role, Project workers included. `/setup-pstack` writes `~/.cursor/rules/pstack-models.mdc`, whose per-role lines override",
    replace:
      '**Defaults for every `task` call.** `mode: "background"` (read each result with `read_agent`), a full-tool agent such as `general-purpose` (it keeps MCP, and `explore` is read-only), file pointers not inlined context, and an explicit model per role, Project workers included. ' +
      'A role value `<model> <effort>`, such as `claude-opus-5.5 xhigh`, means `model: "<model>"` and `reasoning_effort: "<effort>"` on the `task` call. ' +
      "`/setup-pstack` writes the `pstack-models` block in `~/.copilot/copilot-instructions.md` (or `$COPILOT_HOME/copilot-instructions.md`), whose per-role lines override",
  },
  {
    name: "poteto-mode-parent-model",
    file: "skills/poteto-mode/SKILL.md",
    find: "so omit `model` and spawn `generalPurpose`, because `poteto-agent` defaults to Opus 5.5.",
    replace: "so omit `model` and spawn `general-purpose`.",
  },
  {
    name: "poteto-mode-old-setup",
    file: "skills/poteto-mode/SKILL.md",
    find: "If the rule has no `# defaults: 3` line, an older setup wrote it.",
    replace: "If the block has no `# defaults: 3` line, an older setup wrote it.",
  },
  {
    name: "poteto-mode-fable",
    file: "skills/poteto-mode/SKILL.md",
    find: "**Fable 5.2 is an exception.**",
    replace: "**Gemini 4 Neon is an exception.**",
  },
  {
    name: "poteto-mode-fast",
    file: "skills/poteto-mode/SKILL.md",
    find: " Opus 5.5 always runs its `-fast` slug.",
    replace: "",
  },
  {
    name: "poteto-mode-resume",
    file: "skills/poteto-mode/SKILL.md",
    find: "Resume an existing subagent only when",
    replace: "Resume an existing subagent with `write_agent` only when",
  },
  {
    name: "poteto-mode-playbook-todos",
    file: "skills/poteto-mode/SKILL.md",
    find: "Copy its steps into the todolist tool first.",
    replace: "Copy its steps into the `todos` table with the `sql` tool first, one row per step, and update each row's `status` as you go.",
  },
  {
    name: "authoring-a-skill-format",
    file: "skills/poteto-mode/playbooks/authoring-a-skill.md",
    find: "1. Use the **create-skill** skill (Cursor's built-in for authoring SKILL.md files).",
    replace:
      "1. Write the skill as a `SKILL.md` in the Agent Skills format: YAML frontmatter with a `name` that matches its folder and a `description`, then the body.",
  },
  {
    name: "autonomous-run-wake",
    file: "skills/poteto-mode/playbooks/autonomous-run.md",
    find: "2. Pick the wake mechanism using Cursor's `/loop` command (a built-in, not a pstack skill).",
    replace:
      "2. Pick the wake mechanism. In the Desktop App, `save_session_automation` wakes this session on a schedule. In the CLI, keep iterating in this session, and wait on events with background `bash` commands or background agents.",
  },
  {
    name: "autopilot-full-owner",
    file: "skills/poteto-mode/playbooks/autopilot-full.md",
    find: "Each owner is a Cursor cloud agent that builds,",
    replace: `Each owner is a child session with its own worktree. ${CHILD_SESSION} The owner builds,`,
  },
  {
    name: "autopilot-full-loop",
    file: "skills/poteto-mode/playbooks/autopilot-full.md",
    find: "On the operator's go, arm `/loop 1h` to audit until no delegated work is left,",
    replace:
      'On the operator\'s go, schedule an hourly audit until no delegated work is left: in the Desktop App, `save_session_automation` with `interval: "minutes"` and `every_minutes: 60`, and in the CLI, run the audit from this session each hour,',
  },
  {
    name: "bug-fix-loop",
    file: "skills/poteto-mode/playbooks/bug-fix.md",
    find: " Drive a long or stubborn hunt with Cursor's `/loop` command.",
    replace: " Drive a long or stubborn hunt as an autonomous run per `autonomous-run.md`.",
  },
  {
    name: "eval-transcripts",
    file: "skills/poteto-mode/playbooks/eval.md",
    find: "Read each candidate's local transcript under the active workspace's `agent-transcripts/` directory (the system prompt names this path). Do not glob across `~/.cursor/projects/*/`.",
    replace:
      "Read each candidate's transcript: its session's `events.jsonl` under `~/.copilot/session-state/<session-id>/`, or this session's `events.jsonl` for a `task` subagent. Do not read other folders there.",
  },
  {
    name: "opening-a-pr-tool",
    file: "skills/poteto-mode/playbooks/opening-a-pr.md",
    find: "Open PRs ready, through the run's PR tool with `draft: false`. Without one, use `gh pr create` without `--draft`,",
    replace: "Open PRs ready. In the Desktop App, use `create_pull_request` with `draft: false`. In the CLI, use `gh pr create` without `--draft`,",
  },
  {
    name: "session-pickup-trail",
    file: "skills/poteto-mode/playbooks/session-pickup.md",
    find: "A local transcript under the active workspace's `agent-transcripts/` directory (the system prompt names the path. Do not glob across `~/.cursor/projects/*/`, that crosses workspace boundaries and reads private chats from unrelated projects), a cloud-agent URL, or a pushed branch.",
    replace: `A session transcript (${SESSION_FOLDERS.replace(/\.$/, "")}. Read only this workspace's sessions, since other folders hold private chats from unrelated projects), a Copilot session, or a pushed branch.`,
  },
  {
    name: "shipping-verifier",
    file: "skills/poteto-mode/playbooks/shipping.md",
    find: "One verifier per PR, each a Cursor cloud agent, runs the change",
    replace: `One verifier per PR, each a child session with its own worktree, runs the change`,
  },
  {
    name: "shipping-verifier-spawn",
    file: "skills/poteto-mode/playbooks/shipping.md",
    find: "Only a verdict from an agent that did not write the code counts,",
    replace: `${CHILD_SESSION} Only a verdict from an agent that did not write the code counts,`,
  },
  {
    name: "shipping-watch",
    file: "skills/poteto-mode/playbooks/shipping.md",
    find: "`scripts/watch-pr/watch-pr --queued-stack` under `/loop` until",
    replace: '`scripts/watch-pr/watch-pr --queued-stack` in a background `bash` command (`mode: "async"`, then `read_bash`) until',
  },
  {
    name: "visual-parity-loop",
    file: "skills/poteto-mode/playbooks/visual-parity.md",
    find: "`/loop` per component until the diff is zero.",
    replace: "Iterate per component until the diff is zero.",
  },
  {
    name: "worktree-cleanup-audit",
    file: "skills/poteto-mode/playbooks/worktree-cleanup.md",
    find: "misses one that lives at `.cursor/worktrees/myrepo/x` (principle-encode-lessons-in-structure). It classifies each worktree by size, age, merge state, uncommitted work, PR state, and the newest chat that touched it, then suggests a bucket. The transcript scan is slow, so background it.",
    replace:
      "misses one that lives at `~/.copilot/repos/copilot-worktrees/myrepo/x` (principle-encode-lessons-in-structure). It classifies each worktree by size, age, merge state, uncommitted work, and PR state, then suggests a bucket. Its `LAST_CHAT` column reads only another harness's transcripts, so it stays empty here. To find the newest chat that touched a worktree, search `~/.copilot/session-state/*/events.jsonl` for its path. That scan is slow, so background it.",
  },
  {
    name: "worktree-cleanup-app-cache",
    file: "skills/poteto-mode/playbooks/worktree-cleanup.md",
    find: /`~\/Library\/Application Support\/Cursor` \([^)]*\), /g,
    replace: "",
  },
  {
    name: "recall-transcripts",
    file: "skills/recall/SKILL.md",
    find: 'Transcripts live at `~/.cursor/projects/<slug>/agent-transcripts/<uuid>/<uuid>.jsonl`, where `<slug>` is the workspace path with the leading slash dropped and each "/" turned into "-" (so `/Users/you/proj` becomes `Users-you-proj`). Every line is one chat message.',
    replace:
      'Transcripts live at `~/.copilot/session-state/<session-id>/events.jsonl`. The current session\'s folder is the "Session folder" path in your context. Another session belongs to this workspace when its folder\'s `workspace.yaml` has this workspace as `cwd`. Every line is one event. When the session has `session_store_sql`, query past sessions with it first.',
  },
  {
    name: "recall-investigators",
    file: "skills/recall/SKILL.md",
    find: "in agent mode because readonly strips MCP access,",
    replace: "as `general-purpose`, not `explore`, because `general-purpose` keeps the session's MCP servers,",
  },
  {
    name: "setup-description",
    file: "skills/setup-pstack/SKILL.md",
    find: "writes an always-applied rule that overrides the skill defaults.",
    replace: "writes a block in ~/.copilot/copilot-instructions.md that overrides the skill defaults.",
  },
  {
    name: "setup-intro",
    file: "skills/setup-pstack/SKILL.md",
    find: "Write `~/.cursor/rules/pstack-models.mdc`, an always-applied rule that sets pstack's model per role.",
    replace:
      "Write the `pstack-models` block in `~/.copilot/copilot-instructions.md`, or `$COPILOT_HOME/copilot-instructions.md` when `COPILOT_HOME` is set. Copilot loads that file into every new session in the CLI and the Desktop App, so the block sets pstack's model per role.",
  },
  {
    name: "setup-detect",
    file: "skills/setup-pstack/SKILL.md",
    find: "Enumerate the model slugs you can pass to a `Task` subagent in this session. That is the dependable source. If Cursor also exposes a models API or CLI that lists the user's entitled models, prefer it for completeness. If you cannot detect any, ask the user to paste the slugs they have access to.",
    replace:
      "List the models you can pass to a `task` subagent in this session: the `model` values that the `task` tool schema lists, each with the `reasoning_effort` values the schema allows for it. That is the dependable source. Write a real model as `<model> <effort>`, such as `claude-opus-5.5 xhigh`. If you cannot detect any, ask the user to paste the models they have access to.",
  },
  {
    name: "setup-detect-aliases",
    file: "skills/setup-pstack/SKILL.md",
    find: "even though they are not detected slugs.",
    replace: "even though they are not detected models.",
  },
  {
    name: "setup-load",
    file: "skills/setup-pstack/SKILL.md",
    find: "is the rule shape shown in step 5 below. If `~/.cursor/rules/pstack-models.mdc` already exists, read it and",
    replace: "is the block shape shown in step 5 below. If `~/.copilot/copilot-instructions.md` already has a `pstack-models` block, read it and",
  },
  {
    name: "setup-old-gemini",
    file: "skills/setup-pstack/SKILL.md",
    find: "Older defaults put another Gemini model, then `gemini-4-neon-high`, in the panel seat. So in any rule, a `gemini-4-neon-high` entry, or a `gemini-4-*` entry other than `gemini-4-neon-*`, in a panel role (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`) is an old default. Each one becomes `gemini-4-neon-xhigh`. A Gemini 4 Neon entry at any other level is the user's choice and stays.",
    replace:
      "Older defaults put another Gemini model, then `gemini-4-neon-high`, in the Gemini seat. So in any block, a `gemini-4-*` entry other than a `gemini-4-neon` entry in a panel role (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`), or a `gemini-4-neon-high` entry in `arena cross-judge pool`, is an old default. Each one becomes `gemini-4-neon-xhigh`. Any other Gemini 4 Neon entry is the user's choice and stays. " +
      "An earlier GitHub Copilot setup wrote `inherit-parent` in the first panel seat. So an `arena runners` or `interrogate reviewers` list of `inherit-parent`, one `claude-opus-*` entry, and one `gemini-4-neon` entry, in that order, takes the role's step 5 list.",
  },
  {
    name: "setup-old-pool",
    file: "skills/setup-pstack/SKILL.md",
    find: "list of exactly one `claude-fable-*` entry, one `claude-opus-*` entry, and one `gemini-*` entry, in any order, takes the role's step 5 list. Fable and Opus are one vendor, so the Fable entry could judge only where the Opus entry also could.",
    replace:
      "list of exactly one `claude-opus-*` entry and two `gemini-4-neon` entries, in any order, takes the role's step 5 list. The two Gemini entries are one vendor, so the second could judge only where the first also could.",
  },
  {
    name: "setup-old-grok",
    file: "skills/setup-pstack/SKILL.md",
    find: "an old slug is one that matches `grok-*`.",
    replace: "an old model is one that matches `grok-*`.",
  },
  {
    name: "setup-families",
    file: "skills/setup-pstack/SKILL.md",
    find: "Families are the ones Phase A of the **arena** skill defines, so Fable is its own family.",
    replace: "Families are the ones Phase A of the **arena** skill defines.",
  },
  {
    name: "setup-effort",
    file: "skills/setup-pstack/SKILL.md",
    find: "Set the effort token of every real slug in the role, panel entries included, to the role's target. The effort token is the last token, or the one before a trailing `fast`. If the result is not a detected slug, use the same family's detected slug with the highest effort at or below the target,",
    replace:
      "Set the effort of every real model in the role, panel entries included, to the role's target. The effort is the last token. If the result is not detected, use the same family's detected model with the highest effort at or below the target,",
  },
  {
    name: "setup-fast",
    file: "skills/setup-pstack/SKILL.md",
    find: " Opus 5.5 always runs its `-fast` slug, so every Opus 5.5 value ends in `-fast`. Fable 5.2 and Gemini have no fast slug, so never write one. Gemini 4 Neon slugs run from `low` to `xhigh` with no `max` or `fast` slug, so its seat runs at `gemini-4-neon-xhigh`, its top slug. A Gemini 4 Neon entry in a panel role takes its own target,",
    replace:
      " Never write `fast` or `max`. Gemini 4 Neon runs from `low` to `xhigh`, so the Gemini seat runs at `gemini-4-neon-xhigh`, its top level. In a panel role, the Gemini seat is the last Gemini 4 Neon entry, and it takes its own target,",
  },
  {
    name: "setup-judge-vendor",
    file: "skills/setup-pstack/SKILL.md",
    find: " Fable and the other Claude models are one vendor.",
    replace: "",
  },
  {
    name: "setup-write",
    file: "skills/setup-pstack/SKILL.md",
    find: "Write `~/.cursor/rules/pstack-models.mdc` with `alwaysApply: true`, the `# defaults: 3` line, a `# budget` line with the chosen label and the effort that label names, and one line per role, using the same labels poteto-mode uses. Overwrite the whole file so re-runs stay idempotent. Shape:",
    replace:
      "Write the block in `~/.copilot/copilot-instructions.md`, or `$COPILOT_HOME/copilot-instructions.md` when `COPILOT_HOME` is set. It holds the `<!-- pstack-models:start -->` line, the comment lines, the `# defaults: 3` line, a `# budget` line with the chosen label and the effort that label names, one line per role, using the same labels poteto-mode uses, and the `<!-- pstack-models:end -->` line, with no frontmatter. " +
      "Replace only the old block so re-runs stay idempotent. Append the block when the file has none, and create the file when it does not exist. Never change text outside the block. Never put the role lines in `.github/copilot-instructions.md` or `AGENTS.md`. Shape:",
  },
  {
    name: "setup-write-start",
    file: "skills/setup-pstack/SKILL.md",
    find: "```\n---\ndescription: pstack per-role model choices (overrides skill defaults)\nalwaysApply: true\n---\n",
    replace: "```\n<!-- pstack-models:start -->\n",
  },
  {
    name: "setup-write-comments",
    file: "skills/setup-pstack/SKILL.md",
    find: "# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit Task `model` and spawn `generalPurpose`).",
    replace:
      "# A `<model> <effort>` value: pass `model` and `reasoning_effort` on the `task` call.\n# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit the `task` call's `model` and spawn `general-purpose`).",
  },
  {
    name: "setup-write-end",
    file: "skills/setup-pstack/SKILL.md",
    find: /^(interrogate reviewers: [^\n]*)\n```$/gm,
    replace: "$1\n<!-- pstack-models:end -->\n```",
  },
  {
    name: "setup-confirm",
    file: "skills/setup-pstack/SKILL.md",
    find: "and that it applies to new sessions.",
    replace: "and that it applies to new sessions. In the CLI, start one with `/new`.",
  },
  {
    name: "setup-rule-to-block",
    file: "skills/setup-pstack/SKILL.md",
    find: /\b(A|the|no) rule\b/g,
    replace: "$1 block",
    count: 6,
  },
  {
    name: "show-me-your-work-transcript",
    file: "skills/show-me-your-work/SKILL.md",
    find: "Read this run's transcript under the active workspace's `agent-transcripts/` directory (the system prompt names the path). Don't glob across `~/.cursor/projects/*/`.",
    replace:
      'Read this run\'s transcript, `events.jsonl` in the current session\'s folder (the "Session folder" path in your context). Don\'t read other folders under `~/.copilot/session-state/`.',
  },
  {
    name: "swarm-model",
    file: "skills/swarm/SKILL.md",
    find: "If the rule or that line is missing,",
    replace: "If the block or that line is missing,",
  },
  {
    name: "swarm-model-fallback",
    file: "skills/swarm/SKILL.md",
    find: "the closest valid slug of the same family from its error message.",
    replace: "the closest valid model of the same family from its `model` list.",
  },
  {
    name: "swarm-phase-b",
    file: "skills/swarm/SKILL.md",
    find: 'Spawn all N workers in one message with `subagent_type: generalPurpose`, `environment: "cloud"`, `run_in_background: true`, and the step 3 model, left unset for `auto` or `inherit-parent`. Use `environment: "local"` only when the worker needs access to something on the user\'s computer.\n\nWhen a worker must start from a non-default pushed branch, pass `cloud_base_branch`.',
    replace:
      "Give each worker its own git worktree, and spawn all N in one message with the step 3 model, left unset for `auto` or `inherit-parent`. " +
      "In the Desktop App, call `create_session` once per worker with a `kickoff` that holds the brief, `model`, and `reasoning_effort`. Each child runs in its own worktree and reports back. Add `execution_location: \"cloud\"` only when the worker needs a remote machine. " +
      'In the CLI, run `git worktree add <path> <branch>` per worker, then spawn `task` with `agent_type: "general-purpose"` and `mode: "background"`, put the worktree path in the brief, tell the worker to work only there, and read each result with `read_agent`. ' +
      "Spawn a plain `task` in this checkout only when the worker needs this checkout's own state, such as uncommitted changes or a running process.\n\n" +
      "When a worker must start from a non-default pushed branch, pass it as `base_branch` on `create_session`, or check it out in the CLI worktree.",
  },
];

// Hits allowed after translation. `skip` adds a generated `Skipped in GitHub Copilot` line under the file's heading.
export const RESIDUAL_ALLOWLIST = [
  {
    file: "skills/make-bot-ui/SKILL.md",
    term: /`update_state`/g,
    reason: "webhook routines exist only in Cursor Automations, so the skip note covers the steps that call it",
    skip: {
      step: "creating the webhook routine with `update_state`, copying its URL and sender key from the Routines panel, the secret-request card, and the webhook wake",
      reason:
        "GitHub Copilot has no webhook routines or secret-request cards. Build and host the page with `<webhook-url>` and `<sender-key>` placeholders in the server config, and name both in your reply",
    },
  },
  {
    file: "skills/make-bot-ui/SKILL.md",
    term: /`https:\/\/api2\.cursor\.sh\/automations\/webhook\/<id>`/g,
    reason: "the webhook URL format of a Cursor Automations routine, which the skip note covers",
  },
  {
    file: "skills/poteto-mode/references/bugbot-triage.md",
    term: /Bugbot/g,
    reason: "Bugbot comments on a GitHub PR are ordinary review threads, so the triage text applies as written",
  },
  {
    file: "skills/poteto-mode/playbooks/babysit.md",
    term: /Bugbot/g,
    reason: "Bugbot comments on a GitHub PR are ordinary review threads, so the triage text applies as written",
  },
];

// Not Cursor terms: the cursor-team-kit plugin, this repository's URLs and marketplace name, and TypeScript `readonly` fields.
export const RESIDUAL_MASKS = [/cursor-team-kit/g, /https:\/\/github\.com\/cursor\/plugins\S*/g, /(?<![.\w])cursor\/plugins\b/g, /pstack@cursor-plugins/g];

export const RESIDUAL_TERMS = [
  { name: "`Task`", re: /`Task`|\bTask (?:tool|subagent|call|spawn)/ },
  { name: "AskQuestion", re: /AskQuestion/ },
  { name: "todolist", re: /\btodo ?list\b/i },
  { name: "generalPurpose", re: /generalPurpose/ },
  { name: "subagent_type", re: /subagent_type/ },
  { name: "unprefixed agent", re: /`poteto-agent`|`comment-sicko`|"poteto-agent"|"comment-sicko"/ },
  { name: "readonly", re: /\breadonly\b(?!\s+__brand)|readonly\/Ask/ },
  { name: "environment", re: /environment: "(?:cloud|local)"/ },
  { name: "cloud_base_branch", re: /cloud_base_branch/ },
  { name: "run_in_background", re: /run_in_background/ },
  { name: "`resume`", re: /`resume`/ },
  { name: "file_attachments", re: /file_attachments/ },
  { name: "model slug", re: /\bclaude-[a-z]+-\d+-\d+|\b(?:grok|gpt)-\d+-\d+/ },
  { name: "fast slug", re: /(?:xhigh|high|medium|low|max)-fast\b|`-fast`/ },
  { name: "Fable", re: /\bFable\b|claude-fable/ },
  { name: ".mdc rule", re: /\.mdc\b|always-applied rule/ },
  { name: "Cursor paths", re: /\.cursor\/|\.cursor-plugin|~\/\.cursor\b|plugins\/cache\// },
  { name: "transcripts", re: /agent-transcripts/ },
  { name: "Cursor-only feature", re: /Bugbot|[Aa]utomations? routine|[Cc]loud[ -][Aa]gent|PR tool|update_state|api2\.cursor\.sh/ },
  { name: "Cursor built-in", re: /(?:^|[\s(`])\/loop\b|create-skill|built-in babysit|Custom Modes?\b|Plan Mode/ },
  { name: "Cursor docs", re: /cursor\.com/ },
  { name: "Cursor", re: /cursor/i },
];

export const COPILOT_TRANSLATION = {
  scope: copilotScope,
  tokens: TOKEN_RULES,
  anchored: ANCHORED_RULES,
  allowlist: RESIDUAL_ALLOWLIST,
  masks: RESIDUAL_MASKS,
  residual: RESIDUAL_TERMS,
};

function skillOf(path) {
  return path.match(/^skills\/([^/]+)\//)?.[1];
}

// The generated line that tells the agent where a named pstack skill lives, or undefined when the file names none.
export function routeLine(path, text, skills) {
  const self = skillOf(path);
  if (!self) return undefined;
  const names = new Set(skills);
  const kinds = new Set();
  for (const [, name, principle] of text.matchAll(/\*\*([a-z0-9-]+)\*\*( principle)?/g)) {
    if (principle && names.has(`principle-${name}`)) kinds.add("principle");
    else if (names.has(name) && name !== self) kinds.add("skill");
  }
  for (const [, name] of text.matchAll(/`\/([a-z0-9-]+)`/g)) if (names.has(name) && name !== self) kinds.add("skill");
  if (kinds.size === 0) return undefined;
  const rel = posix.relative(posix.dirname(path), "skills");
  if (text.includes(`\`${rel}/<name>/SKILL.md\``)) return undefined;
  const skill = `A pstack skill named here as **<name>** or \`/<name>\` lives at \`${rel}/<name>/SKILL.md\``;
  const principle = `a **<name>** principle at \`${rel}/principle-<name>/SKILL.md\``;
  if (!kinds.has("skill")) {
    return `A **<name>** principle named here lives at \`${rel}/principle-<name>/SKILL.md\`, relative to this file. To apply one, read its file with \`view\` and follow it.`;
  }
  if (!kinds.has("principle")) return `${skill}, relative to this file. To run one, read its file with \`view\` and follow it.`;
  return `${skill}, and ${principle}, relative to this file. To run or apply one, read its file with \`view\` and follow it.`;
}

export function skipNotes(path, allowlist) {
  const skips = allowlist.filter((entry) => entry.file === path && entry.skip);
  if (skips.length === 0) return undefined;
  return [
    "GitHub Copilot cannot run some steps here. When you reach one, put its line in your reply and go on. Do not stop, ask, or retry.",
    "",
    ...skips.map(({ skip }) => `- Skipped in GitHub Copilot: ${skip.step}. ${skip.reason}.`),
  ].join("\n");
}

// After a leading heading, or at the top of the body when the body does not start with one.
function insertNotes(text, notes) {
  const lines = text.split("\n");
  let at = 0;
  if (lines[0] === "---") at = lines.indexOf("---", 1) + 1;
  while (at < lines.length && lines[at].trim() === "") at++;
  if (/^#{1,6} /.test(lines[at] ?? "")) at++;
  let rest = at;
  while (rest < lines.length && lines[rest].trim() === "") rest++;
  const head = lines.slice(0, at);
  return [...head, ...(head.length > 0 && head.at(-1) !== "" ? [""] : []), notes, "", ...lines.slice(rest)].join("\n");
}

export function translateFile(path, text, translation = COPILOT_TRANSLATION, skills = []) {
  const scope = translation.scope(path);
  const problems = [];
  const hits = new Map();
  if (!scope) return { text, problems, hits };
  if (scope === "full") {
    for (const rule of translation.anchored.filter((rule) => rule.file === path)) {
      const expected = rule.count ?? 1;
      const result = applyRule(text, rule.find, rule.replace);
      if (result.count !== expected) {
        problems.push(`rule "${rule.name}" expected ${expected} match${expected === 1 ? "" : "es"} in ${path}, found ${result.count}; upstream changed`);
      }
      text = result.text;
    }
  }
  for (const rule of translation.tokens) {
    const result = applyRule(text, rule.pattern, rule.replace);
    hits.set(rule.name, result.count);
    text = result.text;
  }
  if (scope === "full") {
    const notes = [routeLine(path, text, skills), skipNotes(path, translation.allowlist)].filter(Boolean);
    if (notes.length > 0) text = insertNotes(text, notes.join("\n\n"));
  }
  return { text, problems, hits };
}

// Translates every in-scope file of a tree, keyed by tree-relative path. Throws a TranslationError that lists every rule that drifted.
export function translateTree(texts, translation = COPILOT_TRANSLATION) {
  const skills = [...texts.keys()].map((path) => path.match(/^skills\/([^/]+)\/SKILL\.md$/)?.[1]).filter(Boolean);
  const problems = [];
  for (const rule of translation.anchored) {
    if (!texts.has(rule.file)) problems.push(`rule "${rule.name}" targets ${rule.file}, which is not in the tree; upstream changed`);
    else if (translation.scope(rule.file) !== "full") problems.push(`rule "${rule.name}" targets ${rule.file}, which gets token rules only`);
  }
  const totals = new Map(translation.tokens.map((rule) => [rule.name, 0]));
  const out = new Map();
  for (const [path, text] of texts) {
    const result = translateFile(path, text, translation, skills);
    out.set(path, result.text);
    problems.push(...result.problems);
    for (const [name, count] of result.hits) totals.set(name, totals.get(name) + count);
  }
  for (const [name, count] of totals) if (count === 0) problems.push(`token rule "${name}" matched nothing in the tree; upstream changed`);
  if (problems.length > 0) throw new TranslationError(problems, out);
  return out;
}

const blank = (match) => match.replace(/[^\n]/g, " ");

// Fails on any Cursor term left in a fully translated file, outside the allowlist, and on any allowlist entry that no longer matches.
export function scanResidual(texts, translation = COPILOT_TRANSLATION) {
  const problems = [];
  const masked = new Map([...texts].filter(([path]) => translation.scope(path) === "full"));
  for (const entry of translation.allowlist) {
    const text = masked.get(entry.file);
    const count = text === undefined ? 0 : [...text.matchAll(entry.term)].length;
    if (count === 0) {
      problems.push(`allowlist entry ${entry.term} for ${entry.file} matched nothing; remove it`);
      continue;
    }
    masked.set(entry.file, text.replace(entry.term, blank));
  }
  for (const [path, text] of masked) {
    const original = texts.get(path).split("\n");
    let clean = text;
    for (const mask of translation.masks) clean = clean.replace(mask, blank);
    clean.split("\n").forEach((line, index) => {
      const terms = translation.residual.filter(({ re }) => re.test(line)).map(({ name }) => name);
      if (terms.length > 0) problems.push(`${path}:${index + 1} has ${terms.join(", ")}: ${original[index].trim().slice(0, 160)}`);
    });
  }
  if (problems.length > 0) throw new TranslationError(problems);
}
