# Guide

- [First start](#first-start)
- [Your company](#your-company)
- [Tools](#tools)
- [Objectives and key results](#objectives-and-key-results)
- [Runs](#runs)
- [Waiting](#waiting)
- [The vault](#the-vault)
- [Shortcuts](#shortcuts)
- [Files](#files)

## First start

The setup asks for 3 things:

1. **Your name.**
2. **A folder for agents.** The default is `~/Foki`. A new folder becomes an Obsidian vault. After you connect a tool, an agent fills it. An agent works in this folder and keeps its notes there. An existing folder with notes also works.
3. **A model.**

Then the page "Company" opens.

## Your company

Foki has no fixed idea of how a company works. An agent learns it, and you decide what applies.

1. **Connect tools.** Tools of your Claude account show here too. One press opens them for reading.
2. **Press "Learn my company".** You write the name, the website and what costs you the most time. The agent reads your tools and your website. Its rules say that it changes nothing there and sends nothing.
3. **Look at the suggestions.** Each one says why. You add, change or skip it. "Add all" adds everything except the goals, and "Undo" takes it back.

| Suggestion | What happens when you add it |
|---|---|
| What the company does | Agents read it before each piece of work |
| Stages of your sales | The sales page gets these columns and this name. You can also hide the page |
| Goals | They go to "Direction", with a source for each number |
| A regular run | It starts at the time that the suggestion shows. Each run uses your model |
| A first task | It becomes a card in Decide. An agent starts after you approve it |
| A missing tool | The page "Tools" opens with this tool |

The suggestions get better with each connected tool. Without a tool, it uses your website and your answers only. You can write everything yourself on the same page.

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

If a smaller number is better, choose "A lower number" in the form of the target.

Agents name a key result on each new card, or they say that the work moves none. Press "Change" on the card if another number is right. Finished work without a number is at the end of the page. There, "Let an agent link them" does it for all. 2 weeks after a task is done, the app shows the value at the start and now, and you say if it helped.

![The OKRs with the progress of each key result](okr.png)

## Runs

The app has a run for your decisions, a daily run and a weekly review. You can add your own runs. You start a run by hand or with a schedule. A schedule works only while the app is open.

To change the instructions of a run of the app, copy its file from `prompts/` to `~/.foki/prompts/`. The app then uses your copy.

## Give work to a person

Open a task and press a name. The app sends a Slack message in your name after 10 seconds. "Undo" stops it. "Change" opens the text, the date and the list of all people.

"Add a person" finds a colleague in your Slack by name. Without a connection to Slack, you can write the member ID.

"Later" on Decide moves a card to the next workday. The key L does the same. The key G opens the list of people.

## Waiting

Activity, "Waiting" shows what waits for another person.

- **Open** goes to the document or the email.
- **Remind** starts an agent that writes an email. It comes to Decide. You read it and send it.
- **Stop waiting** hides the entry. You can show hidden entries again.

## The vault

The folder for agents is an Obsidian vault. To open it, choose "Open folder as vault" in Obsidian and then your folder, for example `~/Foki`. Start with the note `HOME.md`.

- **You write nothing first.** After you connect a tool, an agent fills the vault from it. One time on each workday, it adds what is new. This works while the app is open, and each run uses your model.
- **The folder `foki/`:** the app writes company, goals, numbers, deals, decisions, waiting, team and tools there. It updates them after each change and uses no model for this. Write your own notes below the line at the end of a note. This text stays.
- **`CLAUDE.md`:** the app fills the part between `foki:start` and `foki:end`. Write your own rules above or below it. Each agent reads this file.
- **Turn it off:** Settings, General, "Vault" has one switch for the data of the app and one for the agent. To start the agent at once, use "Fill the vault" in Settings, Runs.
- **Your own folders:** you can rename, add or delete folders. Then change the table in `CLAUDE.md`.
- **Tables:** the files in `views/` need Obsidian 1.9 or newer. You need no plugin.
- **Backup:** you can make the folder a private Git repository. An agent can then commit its changes. Do not make this repository public.

**A folder from an older version:** the app adds only the folder `foki/` to a folder with files. If your `CLAUDE.md` still has the first sentence of the starter vault, the app fills it. To get the new vault, copy the parts that you want from [`vault/`](../vault) into your folder. Keep your own `CLAUDE.md`, `autonomy.md` and `preferences.md`.

- **Another vault:** press "Change" in Settings, General, "Vault". The files in the old folder stay where they are.

## Shortcuts

Open Settings, General. Press the button of a shortcut and then press your keys. Escape goes back, Backspace turns the shortcut off, and "Reset" brings the default back.

| Action | Default |
|---|---|
| Quick entry, from each app | Control, Option, Space (Control, Alt, Space on Windows) |
| Search | Command K (Control K on Windows and Linux) |
| Write what you need | N |
| Approve, reject | Arrow right, arrow left |
| Accept the card | Enter, also from the note. This key is fixed. Shift and Enter makes a new line |
| Card before, next card | Arrow up, arrow down |
| Next workday, who does it | L, G |
| Open a page | No default. You can set one for each page |

The quick entry needs two extra keys, because it works in each app. You can press the keys together or one after the other. The other shortcuts work only in Foki, so one key is enough.

## Files

| Path | Content |
|---|---|
| `~/.foki/config.json` | Your settings. They override `config.default.json`. |
| `~/.foki/mcp.json` | Your MCP servers, with the tokens that you entered for them |
| `~/.foki/secrets.json` | Keys of models and sign-ins to tools |
| `~/.foki/data/db` | The database. One document is one JSON file. |
| `~/.foki/prompts` | The instructions of your own runs |
| `~/Foki` | The folder for agents, an Obsidian vault |

Set `FOKI_HOME` to use another place than `~/.foki`.
