# CLAUDE.md

Read @AGENTS.md first; it is canonical. Skills live in `.claude/skills/` (index: @SKILLS.md).

Claude-specific:
- Use the Skill tool for the matching skill before storage, state-machine, or security-review work.
- Windows + Git Bash: use `node_modules/.bin/netlify`, not a global install. Use forward slashes in bash.
- Keep replies short; put detail in `PROGRESS.md`, not chat.
- Do not spawn subagents for work that fits in one file edit.
