---
name: setup-pstack
description: Configure which models pstack uses per role and at what reasoning budget. Detects your available models and writes a block in ~/.copilot/copilot-instructions.md that overrides the skill defaults. Use for /setup-pstack, "configure pstack models", "pstack budget", or changing pstack's model choices.
---

# Setup pstack

A pstack skill named here as **<name>** or `/<name>` lives at `../<name>/SKILL.md`, relative to this file. To run one, read its file with `view` and follow it.

Write the `pstack-models` block in `~/.copilot/copilot-instructions.md`, or `$COPILOT_HOME/copilot-instructions.md` when `COPILOT_HOME` is set. Copilot loads that file into every new session in the CLI and the Desktop App, so the block sets pstack's model per role.

## Steps

### 1. Detect available models

List the models you can pass to a `task` subagent in this session: the `model` values that the `task` tool schema lists, each with the `reasoning_effort` values the schema allows for it. That is the dependable source. Write a real model as `<model> <effort>`, such as `claude-opus-5.5 xhigh`. If you cannot detect any, ask the user to paste the models they have access to. Never write a real model you have not confirmed is available. The aliases `inherit-parent` and `auto` are always valid even though they are not detected models.

### 2. Load current state

The default role-to-model mapping is the block shape shown in step 5 below. If `~/.copilot/copilot-instructions.md` already has a `pstack-models` block, read it and treat its `# budget` line and its role values as the current choices. Otherwise start from those defaults. A line whose role is not in step 5, such as `hardest tasks`, `architect runners`, `reflect tooling`, or `why investigators`, is from a retired role. Drop it.

Older defaults put another Gemini model, then `gemini-4-neon high`, in the Gemini seat. So in any block, a `gemini-4-*` entry other than a `gemini-4-neon` entry in a panel role (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`), or a `gemini-4-neon high` entry in `arena cross-judge pool`, is an old default. Each one becomes `gemini-4-neon xhigh`. Any other Gemini 4 Neon entry is the user's choice and stays. An earlier GitHub Copilot setup wrote `inherit-parent` in the first panel seat. So an `arena runners` or `interrogate reviewers` list of `inherit-parent`, one `claude-opus-*` entry, and one `gemini-4-neon` entry, in that order, takes the role's step 5 list. Tell the user which entries you replaced.

A block without the `# defaults: 3` line comes from an older setup. That setup wrote a line for every role, so some of its values are old defaults, not choices. Before step 3, replace these values:

- An `arena cross-judge pool` list of exactly one `claude-opus-*` entry and two `gemini-4-neon` entries, in any order, takes the role's step 5 list. The two Gemini entries are one vendor, so the second could judge only where the first also could.
- A `# budget: unlimited` line becomes `large`, because no role runs above `xhigh`.
- If the block has no `# defaults: 2` line either, an old model is one that matches `grok-*`. An old model in `feature, refactoring`, `bug-fix`, `perf-issue`, `hillclimb`, or `swarm workers` takes the role's step 5 default. In a panel role (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`), a list of exactly one `claude-opus-*` entry and one old model, in either order, takes the role's step 5 list. In any other list, each old model becomes `claude-opus-5.5 high`.

Every other value is the user's choice and stays, including an old model in any other role and every `inherit-parent` or `auto` value. Tell the user which values you replaced.

### 3. Budget, map, and confirm

**(a) Ask for a budget.** Prefer `ask_user` over free text. Offer these three options with these exact labels, and name the current budget when the block records one. With no block, say that `large` matches the skill defaults.

- `large — xhigh reasoning`
- `medium — high reasoning`
- `small — medium reasoning`

**(b) Apply it.** Build the working table from the skill defaults, and on a re-run keep any role you changed by family, list, or alias (`inherit-parent`, `auto`). Families are the ones Phase A of the **arena** skill defines. Each role has a target effort, which is its default's effort moved by the budget. `large` keeps it, `medium` lowers it one step, and `small` lowers it two steps, on the ladder `xhigh` > `high` > `medium` > `low`. No role runs above `xhigh`, and a target at the bottom of the ladder stays there. Most defaults are at `xhigh`, and each budget label names where those land. Set the effort of every real model in the role, panel entries included, to the role's target. The effort is the last token. If the result is not detected, use the same family's detected model with the highest effort at or below the target, else mark the role as needing a choice. `inherit-parent` and `auto` do not change. So `medium` turns `claude-opus-5.5 xhigh` into `claude-opus-5.5 high` and `claude-opus-5.5 high` into `claude-opus-5.5 medium`, and `small` turns them into `claude-opus-5.5 medium` and `claude-opus-5.5 low`. Never write `fast` or `max`. Gemini 4 Neon runs from `low` to `xhigh`, so the Gemini seat runs at `gemini-4-neon xhigh`, its top level. In a panel role, the Gemini seat is the last Gemini 4 Neon entry, and it takes its own target, `xhigh` moved by the budget, so `large` keeps `gemini-4-neon xhigh`, `medium` writes `gemini-4-neon high`, and `small` writes `gemini-4-neon medium`.

**(c) Show the roles and confirm.** Show every role with its model, marking any real model not in the detected set as needing a choice. Also list each line step 2 dropped. Ask whether to accept as-is or change specific roles, offering the detected models at `xhigh` or below plus `inherit-parent` and `auto` (both mean: this role runs on the parent chat model, which is how Auto users stay on Auto) as the options. Prefer `ask_user` over free text. For panel roles (arena runners, interrogate reviewers) the value is a list, and one subagent runs per entry, alias entries included, so the list length sets the count. `arena cross-judge pool` is also a list, but Arena runs one judge. It tries only values from a vendor other than the parent's, in list order, so order it by preference. An `inherit-parent` or `auto` value never judges. `swarm workers` is the default model for every worker unless a race or comparison assigns another model per arm.

### 4. Validate

Every real model written must be in the detected set and at `xhigh` or below. `inherit-parent` and `auto` always pass. If a chosen real model is not available, stop and ask again.

### 5. Write the block

Write the block in `~/.copilot/copilot-instructions.md`, or `$COPILOT_HOME/copilot-instructions.md` when `COPILOT_HOME` is set. It holds the `<!-- pstack-models:start -->` line, the comment lines, the `# defaults: 3` line, a `# budget` line with the chosen label and the effort that label names, one line per role, using the same labels poteto-mode uses, and the `<!-- pstack-models:end -->` line, with no frontmatter. Replace only the old block so re-runs stay idempotent. Append the block when the file has none, and create the file when it does not exist. Never change text outside the block. Never put the role lines in `.github/copilot-instructions.md` or `AGENTS.md`. Shape:

```
<!-- pstack-models:start -->
# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# A `<model> <effort>` value: pass `model` and `reasoning_effort` on the `task` call.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit the `task` call's `model` and spawn `general-purpose`). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: claude-opus-5.5 xhigh
bug-fix: claude-opus-5.5 xhigh
perf-issue: claude-opus-5.5 xhigh
hillclimb: claude-opus-5.5 xhigh
judgment and prose: claude-opus-5.5 xhigh
arena runners: gemini-4-neon high, claude-opus-5.5 high, gemini-4-neon xhigh
arena cross-judge pool: claude-opus-5.5 high, gemini-4-neon xhigh
swarm workers: claude-opus-5.5 high
interrogate reviewers: gemini-4-neon high, claude-opus-5.5 high, gemini-4-neon xhigh
<!-- pstack-models:end -->
```

### 6. Confirm

Tell the user the block was written and that it applies to new sessions. In the CLI, start one with `/new`. Re-running this skill updates it.

### 7. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." On yes, invoke `/create-verification-skill` (resolves wherever pstack is installed: workspace, user, or plugin). On no, move on without pushing.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." On yes, invoke `/create-formal-verification-skill` (resolves wherever pstack is installed: workspace, user, or plugin). On no, move on without pushing.
