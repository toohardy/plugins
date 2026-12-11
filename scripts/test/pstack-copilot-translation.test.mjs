import assert from "node:assert/strict";
import { test } from "node:test";

import { COPILOT_TRANSLATION, copilotModel, scanResidual, translateTree, TranslationError } from "../pstack-copilot-translation.mjs";

const translation = (overrides) => ({ ...COPILOT_TRANSLATION, anchored: [], tokens: [], allowlist: [], ...overrides });

const tree = (entries) => new Map(Object.entries(entries));

const problemsOf = (run) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof TranslationError, `expected a TranslationError, got ${error}`);
    return error.problems;
  }
  assert.fail("expected a TranslationError");
};

test("copilotModel maps Cursor slugs to a Copilot model and effort", () => {
  assert.equal(copilotModel("claude-opus-5-5-xhigh-fast"), "claude-opus-5.5 xhigh");
  assert.equal(copilotModel("claude-opus-5-5-high"), "claude-opus-5.5 high");
  assert.equal(copilotModel("claude-haiku-4-5-low"), "claude-haiku-4.5 low");
  assert.equal(copilotModel("claude-sonnet-5-5-medium"), "claude-sonnet-5.5 medium");
});

test("copilotModel runs Fable on Gemini 4 Neon and caps Gemini at xhigh", () => {
  assert.equal(copilotModel("claude-fable-5-2-high"), "gemini-4-neon high");
  assert.equal(copilotModel("claude-fable-5-2-max"), "gemini-4-neon xhigh");
  assert.equal(copilotModel("gemini-4-neon-medium"), "gemini-4-neon medium");
  assert.equal(copilotModel("gemini-4-neon-max"), "gemini-4-neon xhigh");
});

test("copilotModel leaves unknown slugs unmapped", () => {
  assert.equal(copilotModel("gpt-5-5-high"), undefined);
  assert.equal(copilotModel("claude-opus-5.5"), undefined);
});

test("translateTree applies anchored rules before token rules", () => {
  const out = translateTree(
    tree({ "skills/a/SKILL.md": "# A\n\nUse `Task` with claude-opus-5-5-xhigh-fast.\n" }),
    translation({
      anchored: [{ name: "a-task", file: "skills/a/SKILL.md", find: "Use `Task`", replace: "Spawn `task`" }],
      tokens: [{ name: "slug", pattern: /claude-opus-5-5-xhigh-fast/g, replace: (slug) => copilotModel(slug) }],
    }),
  );
  assert.equal(out.get("skills/a/SKILL.md"), "# A\n\nSpawn `task` with claude-opus-5.5 xhigh.\n");
});

test("translateTree names an anchored rule whose count no longer matches upstream", () => {
  const problems = problemsOf(() =>
    translateTree(
      tree({ "skills/a/SKILL.md": "# A\n\nUse `Task`. Use `Task`.\n" }),
      translation({ anchored: [{ name: "a-task", file: "skills/a/SKILL.md", find: "Use `Task`", replace: "Spawn `task`" }] }),
    ),
  );
  assert.deepEqual(problems, ['rule "a-task" expected 1 match in skills/a/SKILL.md, found 2; upstream changed']);
});

test("translateTree names an anchored rule whose file left the tree", () => {
  const problems = problemsOf(() =>
    translateTree(
      tree({ "skills/a/SKILL.md": "# A\n" }),
      translation({ anchored: [{ name: "gone", file: "skills/b/SKILL.md", find: "x", replace: "y" }] }),
    ),
  );
  assert.deepEqual(problems, ['rule "gone" targets skills/b/SKILL.md, which is not in the tree; upstream changed']);
});

test("translateTree names a token rule that matches nothing", () => {
  const problems = problemsOf(() =>
    translateTree(tree({ "skills/a/SKILL.md": "# A\n" }), translation({ tokens: [{ name: "ask-user", pattern: /AskQuestion/g, replace: "ask_user" }] })),
  );
  assert.deepEqual(problems, ['token rule "ask-user" matched nothing in the tree; upstream changed']);
});

test("translateTree adds a routing line under the heading of a file that names another skill", () => {
  const out = translateTree(
    tree({ "skills/a/SKILL.md": "---\nname: a\n---\n\n# A\n\nRun the **b** skill.\n", "skills/b/SKILL.md": "# B\n" }),
    translation(),
  );
  assert.match(out.get("skills/a/SKILL.md"), /^---\nname: a\n---\n\n# A\n\nA pstack skill named here .* `\.\.\/<name>\/SKILL\.md`.*\n\nRun the \*\*b\*\* skill\.\n$/);
  assert.equal(out.get("skills/b/SKILL.md"), "# B\n");
});

test("scanResidual names an unlisted Cursor term with its line", () => {
  const problems = problemsOf(() => scanResidual(tree({ "skills/a/SKILL.md": "# A\n\nSpawn with `subagent_type`.\n" }), translation()));
  assert.deepEqual(problems, ["skills/a/SKILL.md:3 has subagent_type: Spawn with `subagent_type`."]);
});

test("scanResidual ignores files that get token rules only", () => {
  scanResidual(tree({ "docs/guide/01-setup.md": "Cursor's todo list.\n" }), translation());
});

test("scanResidual accepts an allowlisted term", () => {
  scanResidual(
    tree({ "skills/a/SKILL.md": "# A\n\nCall `update_state`.\n" }),
    translation({ allowlist: [{ file: "skills/a/SKILL.md", term: /`update_state`/g, reason: "test" }] }),
  );
});

test("scanResidual names a stale allowlist entry", () => {
  const problems = problemsOf(() =>
    scanResidual(
      tree({ "skills/a/SKILL.md": "# A\n" }),
      translation({ allowlist: [{ file: "skills/a/SKILL.md", term: /`update_state`/g, reason: "test" }] }),
    ),
  );
  assert.deepEqual(problems, ["allowlist entry /`update_state`/g for skills/a/SKILL.md matched nothing; remove it"]);
});
