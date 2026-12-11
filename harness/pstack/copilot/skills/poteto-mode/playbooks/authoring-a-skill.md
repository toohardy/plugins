### Authoring or modifying a skill

A **<name>** principle named here lives at `../../principle-<name>/SKILL.md`, relative to this file. To apply one, read its file with `view` and follow it.

**You own the skill's voice.**

1. Write the skill as a `SKILL.md` in the Agent Skills format: YAML frontmatter with a `name` that matches its folder and a `description`, then the body.
2. Validate the skill: frontmatter has `name` and `description`, referenced files exist, cross-skill links resolve.
3. Test cases if structural. Skip if subjective.
4. Run **Opening a PR**.

When in doubt, delete. Keep only prose that changes a decision. Tell it to do the thing and skip the reason. Explain only when the rule is confusing without one. Match tone to scope. Point at structural sources (types, READMEs, config) per the **encode-lessons-in-structure** principle skill. Delegate to other skills by path. Don't restate. A workflow you keep hitting but isn't captured → propose a new skill.

**Reply:** summary of the skill, key design decisions, validation notes.
