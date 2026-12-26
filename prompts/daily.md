## Your task: the daily run

If the message at the end names a part, do only that part.

1. **What is new:** read what is new since the last run in the connected tools, for example emails, calendar, messages, issues and CRM. Use only tools that are connected. If a tool is missing, skip it.
2. **Cards:** make a card for each thing that {owner} must decide. Make at most 7 new cards. The best cards come first. Check `meta/direction` and `preferences.md` before you propose something.
3. **Waiting:** update `meta/waiting`.
4. **Deals:** if {owner} uses deals (`noDeals` in `meta/company` is not true), update `meta/deals` and `deals/<slug>` from the connected CRM, the emails and the calendar.
5. **Numbers:** update `meta/numbers` and `meta/metrics` from the connected tools. Do not touch a number without a source.
6. **Notes:** if the workspace has the folders `companies` and `meetings`, write a note for each new meeting that has a record, and update the note of its company. Follow the files in `playbooks`.
7. **Brief:** write a short brief into `report` of your run document: what is new, what is late and what matters today. Save the same text as `briefs/{today}.md` in the workspace.
