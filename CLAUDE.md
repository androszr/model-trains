<!-- BEGIN DARK ARMY PACK — managed, edits here are overwritten -->
@AGENTS.md

<!-- The contract lives in AGENTS.md so that Codex, which never opens this
     file, reads the same text as Claude and Grok. Put only Claude-specific
     notes below this line. -->

## Claude-only notes

- Dark Army's board tools (`dark_army_add_card`, `dark_army_attach_plan`,
  `dark_army_close_card`, `dark_army_needs_manual_check`) arrive in every
  session once Dark Army is installed; its channel only in a session started
  with `claude --dangerously-load-development-channels server:dark-army`.
  Their absence is an ordinary state, not a fault — the skills say what to do
  without them. A session started before the rename carries the same verbs as
  `bob_*`; a session keeps the tool list it was born with.
- Sub-agents are spawned with the `Agent` tool by the `name` in their
  frontmatter under `.claude/agents/`.
<!-- END DARK ARMY PACK -->

## Plays: only the touched ones, for a card

A build, its verifier and the Review & merge reviewer play the scripts the
change touches, by name, once. The builder plays `--size 1280x720`, the
verifier `--size 1440x900`, Review & merge both. `fumble` is the short clumsy
game; the night plays the long one. The whole set is not one of the suites a
review runs: it plays once a night on main (`docs/context.md`, *Playing the
game*). A touched script that fails is a red test. This wins over any plan.

After a repair, the coordinator's message to the verifier names what to play
again, in two lines: `Replay: <scripts> — <why, from the files the repair
changed>` and `Not replayed: <scripts> — <why>`; a failed script is always
replayed, and when the reach cannot be told, every touched script is. This
wins, for plays only, over any plan or pack line that says otherwise
(`docs/context.md`, *Who plays what*, has the rest).

The implementer and the Review & merge reviewer use `--skip-passed` (`pnpm play
all --skip-passed <scripts>`, reporting the skipped ones as skipped); the
verifier never does.

A play that passed on another Mac is named so in `## Work done`, with the
command's last line.

## A play broken in the night

For the session that builds a card, before its own work (not its helpers, not
a planner, a goal's pilot or a reviewer): read
`~/.model-trains/nightly-play/broken.md`. No such file: nothing to do. If it is
there, run `pnpm nightly claim <card id>`. When the answer is that the repair is
yours, make it first, on this card's branch, as a commit of its own ("Repair the
night's play: <script>"), check it with `pnpm play <script> --size <the size
on the page>`, and name it in
`## Work done`; do not file a card for it. When another session has it, carry on
with your own work.
