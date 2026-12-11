# cursor-team-kit harness tree

`copilot/` is generated from `cursor-team-kit/` by `scripts/generate-cursor-team-kit-copilot.mjs`. Do not edit it by hand.

GitHub Copilot installs `copilot/` from `.github/plugin/marketplace.json`. The tree has the kit's skills, README, and LICENSE, and a `plugin.json` in the Agent Plugins 1.0 format. Copilot reads plugin agents from `com.github.copilot/agents/` and plugin rules from `com.github.copilot/rules/`, so the kit's agents and rules go there. The tree leaves out `.cursor-plugin/` and `assets/`.

The script replaces Cursor-only text with GitHub Copilot text from a fixed table. It fails when a table entry does not find its source text exactly once, so a change to the kit cannot silently skip a replacement.

After editing `cursor-team-kit/`, run `node scripts/generate-cursor-team-kit-copilot.mjs` from the repository root and commit the result.
