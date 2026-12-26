# Guide

- [First start](#first-start)
- [Tools](#tools)
- [Objectives and key results](#objectives-and-key-results)
- [Runs](#runs)
- [Waiting](#waiting)
- [The vault](#the-vault)
- [Files](#files)

## First start

The setup asks for 4 things:

1. **Your name.**
2. **A folder for agents.** The default is `~/Naucrates`. A new folder becomes an Obsidian vault with templates and examples. An agent works in this folder and keeps its notes there. An existing folder with notes also works.
3. **A model.**
4. **Tools.** You can connect them later.

## Tools

Open Settings, "Tools". The page has two lists: the connected tools and the tools to explore.

- **Connect:** press "Connect". Most services, for example Notion, Linear, Sentry or PostHog, open their sign-in page. GitHub needs a personal access token.
- **Services without a direct sign-in,** for example Gmail, Slack or HubSpot: the app shows the possible ways. You can use Zapier, a Claude account or your own OAuth client.
- **Your own MCP server:** paste an address, a command or a JSON configuration.
- **Choose what agents can do:** open a tool. One switch turns on reading, one turns on changes, and one turns on deleting and sharing. You can also choose single functions.
- **Disconnect:** agents cannot use the tool any more. Your choice of functions stays for the next time.
- **Delete:** the app also deletes the connection, the sign-in and your choice of functions.

The switch "Let agents act" turns on all functions of all tools, except the ones that send, sign or pay.

Email and invites from the app need Gmail and Google Calendar in your Claude account.

## Objectives and key results

Write your vision and your end goal. Then press "Suggest goals". An agent reads both, and the numbers in your connected tools. It suggests up to 3 objectives.

- Each key result has the value of today, a target, a source and a rule for what counts.
- You add, change or skip each suggestion. Nothing changes before you add it.
- You can also ask for key results for one objective, or for a way to measure one key result.

Each key result shows its progress. If a number is missing, press "Measure it" and choose a way:

1. Let an agent suggest a way.
2. Use a number that is already on the page Numbers.
3. Let an agent measure it. You choose the tool and say what counts.
4. Enter the number yourself. The page asks for a new number after 7 days.

![The OKRs with the progress of each key result](okr.png)

## Runs

The app has a run for your decisions, a daily run and a weekly review. You can add your own runs. You start a run by hand or with a schedule. A schedule works only while the app is open.

To change the instructions of a run of the app, copy its file from `prompts/` to `~/.naucrates/prompts/`. The app then uses your copy.

## Give work to a person

Open a task and press a name. The app sends a Slack message in your name after 10 seconds. "Undo" stops it. "Change" opens the text, the date and the list of all people.

"Later" on Decide moves a card to the next workday. The key L does the same. The key G opens the list of people.

## Waiting

Activity, "Waiting" shows what waits for another person.

- **Open** goes to the document or the email.
- **Remind** starts an agent that writes an email. It comes to Decide. You read it and send it.
- **Stop waiting** hides the entry. You can show hidden entries again.

## The vault

The folder for agents is an Obsidian vault. To open it, choose "Open folder as vault" in Obsidian and then your folder, for example `~/Naucrates`. Start with the note `HOME.md`.

- **Write first:** your role and your work in `CLAUDE.md`. Each agent reads this file.
- **Your own folders:** you can rename, add or delete folders. Then change the table in `CLAUDE.md`.
- **Tables:** the files in `views/` need Obsidian 1.9 or newer. You need no plugin.
- **Backup:** you can make the folder a private Git repository. An agent can then commit its changes. Do not make this repository public.

**A folder from an older version:** the app does not change a folder with files. To get the new vault, copy the parts that you want from [`vault/`](../vault) into your folder. Keep your own `CLAUDE.md`, `autonomy.md` and `preferences.md`.

## Files

| Path | Content |
|---|---|
| `~/.naucrates/config.json` | Your settings. They override `config.default.json`. |
| `~/.naucrates/mcp.json` | Your MCP servers, with the tokens that you entered for them |
| `~/.naucrates/secrets.json` | Keys of models and sign-ins to tools |
| `~/.naucrates/data/db` | The database. One document is one JSON file. |
| `~/.naucrates/prompts` | The instructions of your own runs |
| `~/Naucrates` | The folder for agents, an Obsidian vault |

Set `NAUCRATES_HOME` to use another place than `~/.naucrates`.
