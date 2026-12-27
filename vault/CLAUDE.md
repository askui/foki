# CLAUDE.md: rules for agents in this vault

This folder is the memory for the agents of the app Foki. The app gives each agent the general rules. Foki fills the first part itself from your tools and your goals. You can add your own rules at each time.

## Who I am

<!-- foki:start. Foki writes this part. -->
No data yet. Connect a tool in Foki.
<!-- foki:end -->

## Where things are

| Need | Look in |
|---|---|
| Map of all folders | `HOME.md` |
| Company, goals, numbers, deals and decisions | `foki/foki.md` |
| What I want and what agents learned | `preferences.md` |
| What agents can do without approval | `autonomy.md` |
| Daily briefs | `briefs/YYYY-MM-DD.md` |
| A customer, prospect or partner | `companies/<Company>.md` |
| A meeting | `meetings/YYYY-MM-DD-<topic>.md` |
| A decision that stays valid | `decisions/YYYY-MM-DD-<topic>.md` |
| How to do a task that comes again | `playbooks/` |
| The form of a new note | `templates/` |

The app writes the folder `foki/` from its database. Do not change these notes, and do not copy their numbers into other notes. Link them.

## How to write notes

- One topic, one note. Look for an existing note before you make a new one, and update it.
- Start a new note from the file in `templates/`. Keep its properties at the top, because the tables in `views/` use them.
- Link other notes with `[[note name]]`.
- Give each fact a date and a source: an email, a meeting or a link.
- Put a note without a place into `inbox/`.
- Notes in `examples/` are invented. Never use them as a fact, and never make a card from them.

## My rules

- Write in short sentences.
- Never delete a file that you did not make.
- Never change a file in `.obsidian/` or in `foki/`.
