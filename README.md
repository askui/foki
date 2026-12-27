<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg"><img src="docs/logo.svg" alt="Foki" width="220"></picture>
</p>

<p align="center"><b>One list where you approve the work of your AI agents.</b></p>

<p align="center">
  <a href="https://github.com/askui/foki/releases/latest"><img src="https://img.shields.io/github/v/release/askui/foki?label=release&color=1a1a1a" alt="Latest release"></a>
  <a href="https://github.com/askui/foki/actions/workflows/test.yml"><img src="https://github.com/askui/foki/actions/workflows/test.yml/badge.svg?branch=main" alt="Test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1a1a1a" alt="MIT license"></a>
</p>

Foki is a desktop app for Mac, Windows and Linux. Agents read your tools and propose work as cards. You approve or reject each card. An agent then does the approved work and reports the result.

The app runs on your computer, with your own model and your own MCP servers. Agents keep their notes in an Obsidian vault that you can open and change.

![The page Decide: one large card with a proposal, and the buttons Reject and Send the email](docs/decide.png)

## How it works

1. **An agent proposes.** It reads your email, your calendar, your CRM or your issues, and writes a card. The card says what happens, why, and which text goes out.
2. **You decide.** Swipe right to approve and left to reject. You can also change the text or add context.
3. **An agent does the work.** You see each run and its result.
4. **It learns.** If you reject a card, you can say why. The agent reads this before it proposes again.

## How it works with Obsidian

Agents need a memory. In Foki, this memory is a folder with Markdown notes on your computer: an [Obsidian](https://obsidian.md) vault. You and the agents read and write the same notes.

```mermaid
flowchart LR
  V[Your vault] -->|agents read it| C[Card]
  C -->|you decide| W[An agent does the work]
  W -->|new and updated notes| V
  C -->|the reason for a no| V
```

**Set it up**

1. **Choose the folder** at the first start. The default is `~/Foki`. A new or empty folder gets a copy of the starter vault in [`vault/`](vault).
2. **Open it in Obsidian:** choose "Open folder as vault" and then your folder. Start with the note `HOME.md`. You need no plugin and no sign-in.
3. **Write in `CLAUDE.md`** who you are and which rules apply. Agents read this file first.

**What agents do with it**

| When | What happens in the vault |
|---|---|
| Before an agent proposes or works | It reads `CLAUDE.md` and the notes that fit |
| You reject a card and say why | An agent writes a rule with the date into `preferences.md` |
| After a meeting with a record | The daily run writes a note in `meetings/` and updates the note in `companies/` |
| Each day | The daily run saves a short brief in `briefs/` |
| An agent does a task | It updates the note of the topic, or makes a new one from `templates/` |
| Each week | The weekly review merges rules in `preferences.md` that say the same |

You can change each note yourself in Obsidian. The next run reads your version. The daily run and the weekly review work only if you start them or turn on their schedule.

**You already have a vault?** Choose its folder at the first start or in Settings, General, "Folder for agents". Foki copies nothing into a folder that has files. During a run, agents can add and change notes there, so make a backup first. To use the structure of the starter vault, copy the parts that you want from [`vault/`](vault).

**Good to know**

- Cards, deals, goals and numbers are not in the vault. They are in the database of the app.
- Obsidian is optional. The notes are normal Markdown files.
- The model that you choose gets the text of the notes that an agent reads.
- The folder `examples/` has invented notes. Delete it when you do not need it.

The [guide](docs/guide.md#the-vault) has more details.

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
git clone https://github.com/askui/foki.git
cd foki
npm install
npm start
```

The app opens in your browser. Choose the sample data to look at it first. The sample data is invented. In this mode no agent starts and nothing is sent.

`npm run app` opens the app in its own window.

## Installers

Download the file for your system from the [latest release](https://github.com/askui/foki/releases/latest).

| System | File | First start |
|---|---|---|
| Mac, Apple chip | `...-mac-arm64.dmg` | Open the app one time and close the warning. Then press "Open Anyway" in System Settings, "Privacy & Security". |
| Mac, Intel chip | `...-mac-x64.dmg` | The same |
| Windows | `...-win-x64.exe` | Press "More info" and then "Run anyway". |
| Linux | `...-linux-x86_64.AppImage` | Run `chmod +x` on the file. |

The installers are not signed with a developer certificate yet. This is the reason for the warning. Each release has a file with checksums.

## What you can do with it

| Page | Content |
|---|---|
| **Decide** | All proposals, one card at a time |
| **List** | Your to-dos and the results of agents. Write what you need, and an agent does it. |
| **Deals** | A small sales board. An agent can keep it equal with your CRM. You choose its name and its stages, or you hide it. |
| **Numbers** | Your numbers with small charts, a profit and loss table, and your OKRs |
| **Activity** | Reports, things that wait for other people, and a log of all decisions |
| **Settings** | Your company, runs, models, tools and your direction |

**Quick entry from each app.** Press Control, Option and Space (Control, Alt and Space on Windows). Write a task and press Enter, and an agent starts. You can also start a run there. The shortcut needs the Foki app and not only the browser. You can change it in Settings, General.

**One question for each card: who does it?** An agent, you or a person. You can change it at each time, and you can ask a person for an opinion before you decide.

**A setup for your company.** Connect your tools and press "Learn my company". An agent reads your calendar, emails, CRM or invoices and changes nothing there. Then it suggests the stages of your sales, goals, regular runs and first tasks. It also names tools that are missing. You add, change or skip each suggestion. You can start again at each time in Settings, Company.

**Goals from your vision.** An agent suggests objectives and key results that your tools can measure. You add, change or skip each one.

**Each card names its key result.** A card shows the number that the work must move, for example "Moves ARR, 412,000 EUR of 1,000,000 EUR". After the work is done, the app compares the value at the start with the value now and asks you: "Did it help?"

![Goals that an agent suggests from the vision](docs/suggest.png)

**Nothing waits without a next step.** For each open signature or answer you can open the document, let an agent write a reminder, or stop waiting.

![Things that wait for other people, with a button for the next step](docs/waiting.png)

**Each run on one line.** You see what an agent worked on, what came out and what failed.

![The run history with one line for each run](docs/runs.png)

The [guide](docs/guide.md) describes tools, goals, runs and files in detail.

## Models

| Model | What you need |
|---|---|
| Claude with an API key | A key from the [Claude Console](https://platform.claude.com). You pay for what you use. Claude Code is not necessary. |
| Claude through Claude Code | [Claude Code](https://code.claude.com/docs/en/setup) on this computer. You sign in there with your own account. The app never sees this sign-in. |
| Models with the OpenAI chat format, for example from OpenAI, Google, Mistral or OpenRouter | An address, a model name and an API key |
| Other models with the Anthropic format | An address, a model name and an API key |
| Local models with Ollama or LM Studio | A model that can use tools |

You can choose another model for each run. Runs start by a schedule, so look at the terms of your provider. For Claude, we recommend an API key. Tools of a Claude account, for example Gmail in Claude, work only through Claude Code.

## Tools

You connect tools in Settings, "Tools". The page shows more than 30 known tools, for example Notion, Linear, GitHub, Gmail and Slack. You can also add your own MCP server with an address, a command or a JSON configuration.

You choose for each tool what agents can do. "Disconnect" and "Delete" are on the page of each tool.

![Connected tools and tools to explore](docs/tools.png)

## Foki in Claude and other apps

Foki is also an MCP server. Open Settings, Tools, and press "Connect" at "Use Foki in Claude". Choose Claude Code, the Claude app, or another app with MCP, for example Cursor or Codex. Foki must be open on the same computer.

| The other app can | It cannot |
|---|---|
| Search everything, also by day ("tasks yesterday") | Approve or reject a card |
| Read cards, deals, key results and numbers | See an entry that is marked as private |
| Add a task to your list | Send, sign or pay |
| Propose work. The card waits for your decision | Use a function that you did not turn on |
| Use the functions of your connected tools that you turned on | |

You do not copy a key. "Disconnect all" stops the access of all apps at once. The file `logs/connected-apps.log` in the data folder shows each use. Claude on the web cannot reach Foki, because Foki runs only on your computer. The Linux app file cannot do this yet.

## Safety

- **Sending needs you.** The app sends an email, an invite or a Slack message itself, after you press the button. It waits 10 seconds, so you can undo it. A swipe and an invite ask you first. An agent never gets a function that the app knows as sending, signing or paying.
- **This check has limits.** The app looks at the names of functions. Look at the list of functions of a new server yourself.
- **Calendar events are an exception.** An event with guests sends an invite at once. If you turn on this function for agents, they can invite people without a card.
- **Your data stays in files on your computer.** The app has no telemetry and no account. Your model and your connected tools get the data that an agent sends to them.
- **Your keys** are in the folder `~/.foki`, in `secrets.json` and `mcp.json`. The files are not encrypted. On Mac and Linux, only your user can read them.
- **Your Claude Code settings also apply.** An agent with a Claude model can use what you allowed in Claude Code itself. The app blocks the send functions that it knows. Check your own permissions there.
- **The server** accepts only requests from your computer. Other websites cannot change data or start agents.

An agent can make mistakes, and text from an email or a web page can try to mislead it. Give agents only the folders and the tools that they need.

Report a security problem as described in [SECURITY.md](SECURITY.md).

## Development

```sh
npm test        # starts a test server with an empty database and checks the main functions
npm run dist    # builds the installer for your system
```

```
 page (app/index.html)  <->  local server (server/)  ->  agent (Claude Code or server/agent.mjs)
                                   |                         |
                             JSON files  <-------------------+
```

The page is one HTML file without a framework. The server has two dependencies: the MCP SDK and the Anthropic SDK. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you send a change.

## Earlier names

The app had the name Steering until version 1.1 and the name Naucrates in version 1.2. The folders `~/.naucrates` and `~/.steering` and the variables `NAUCRATES_*` and `STEERING_*` still work.

## License

[MIT](LICENSE), made by [AskUI](https://www.askui.com). The license does not cover the names and the logos of AskUI and Foki.

Foki is an independent project. Anthropic, OpenAI, Google, Obsidian and the other companies named here do not make, check or support it. Their names belong to them. The app uses the names only to say what it works with.
