## Your task: the daily run

If the message at the end names a part, do only that part.

Save the result of each step before you start the next one. A run can stop, and then the finished steps stay.

1. **What is new:** read the notes that changed in the vault since the last run. Then read what is new since the last run in the connected tools, for example emails, calendar, messages, issues and CRM. Use only tools that are connected. If a tool is missing, skip it.
2. **Deals:** only if this vault uses deals (see "Deals" in your rules), update `meta/deals` and `deals/<slug>` from the connected CRM, the emails and the calendar. If the vault has notes with `type: deal`, update these notes and not the index. If it has none, take all open deals from the CRM first and save the index at once. Then add the details. Only read in this step: change nothing in the CRM.
3. **Cards:** make a card for each thing that {owner} must decide. Make at most 7 new cards. The best cards come first. Read `meta/direction` and `preferences.md` first. Start from the vision and the key results: prefer work that moves a key result, and set `goalProposed` on each card.
4. **Waiting:** update `meta/waiting`. Follow "Waiting for other people" in your rules: check each entry, and read all open documents of the tool for signatures.
5. **Numbers:** update `meta/numbers` and `meta/metrics` from the connected tools. Do not touch a number without a source, and never remove one. If a tool for payments is connected, update the accounts too: who pays, who is on trial, and when it ends. Numbers about single people, for example a quota, belong only into `meta/private`.
6. **Notes:** if the workspace has the folders `companies` and `meetings`, write a note for each new meeting that has a record, and update the note of its company. Follow the files in `playbooks`. Skip this step if the run `run-vault` worked today: look in `runs`.
7. **Brief:** write a short brief into `report` of your run document: what is new, what is late and what matters today. Save the same text as `briefs/{today}.md` in the workspace.
