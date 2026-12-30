<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg"><img src="docs/logo.svg" alt="Foki" width="220"></picture>
</p>

<p align="center"><b>One list where you approve the work of your AI agents.</b></p>

<p align="center">
  <a href="https://github.com/askui/foki/releases/latest"><img src="https://img.shields.io/github/v/release/askui/foki?label=release&color=1a1a1a" alt="Latest release"></a>
  <a href="https://github.com/askui/foki/actions/workflows/test.yml"><img src="https://github.com/askui/foki/actions/workflows/test.yml/badge.svg?branch=main" alt="Test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1a1a1a" alt="MIT license"></a>
</p>

Foki is a desktop app for Mac, Windows and Linux, with an app for your iPhone. Agents read your tools and propose work as cards. You approve or reject each card. An agent then does the approved work and reports the result.

The app runs on your computer, with your own model and your own MCP servers. Agents keep their notes in an Obsidian vault that you can open and change.

![The page Decide: one large card with a proposal, and the buttons Reject and Send the email](docs/decide.png)

## How it works

1. **An agent proposes.** It reads your email, your calendar, your CRM or your issues, and writes a card. The card says what happens, why, and which text goes out.
2. **You decide.** Swipe right to approve, left to reject and up to see it later. You can also change the text, add a note, or give the agent files, pictures and folders.
3. **An agent does the work.** You see each run and its result.
4. **It learns.** If you reject a card, you can say why. The agent reads this before it proposes again.

## How it works with Obsidian

Foki keeps everything in a folder on your computer: an [Obsidian](https://obsidian.md) vault. Your notes, tasks, goals, numbers, deals and files are in it. Open a vault that you have, or let Foki make one. Use one vault for each company or project.

```mermaid
flowchart LR
  T[Your tools] -->|an agent writes notes| V
  A[Tasks, goals, numbers] -->|the app stores them| V
  V[Your vault] -->|agents read it| C[Card]
  C -->|you decide| W[An agent does the work]
  W -->|new and updated notes| V
  C -->|the reason for a no| V
```

**Set it up**

1. **Open or create a vault** at the first start. Foki shows the vaults that Obsidian knows. A new vault gets a copy of the starter vault in [`vault/`](vault).
2. **Open it in Obsidian:** choose "Open folder as vault" and then your folder. Start with the note `HOME.md`. You need no plugin and no sign-in.
3. **Connect your tools** in Settings, "Tools". A few minutes later, an agent starts itself and fills the vault.

**What Foki writes**

| When | What happens in the vault |
|---|---|
| You connect a tool | An agent reads the last 4 weeks in it. It writes notes in `companies/`, `meetings/`, `decisions/` and the other folders |
| Each workday | The same agent adds what is new in your tools |
| You change something in the app | The app saves it at once in `.foki/` in the vault |
| A goal, a number or a card changes | The app also writes a note about it into `foki/`. This uses no model |
| Your company, goals or tools change | The app updates its part of `CLAUDE.md`. Agents read this file first |
| Before an agent proposes or works | It reads `CLAUDE.md` and the notes that fit |
| You reject a card and say why | An agent writes a rule with the date into `preferences.md` |
| Each day | The daily run saves a short brief in `briefs/` |
| An agent does a task | It updates the note of the topic, or makes a new one from `templates/` |
| Each week | The weekly review merges rules in `preferences.md` that say the same |

You can change each note yourself in Obsidian. The next run reads your version. In the folder `foki/`, write below the line at the end of a note: the app replaces only the text above it. Change goals and numbers in the app.

The agent works only while the app is open, and each run uses your model. You can turn it off in Settings, General, "This vault". The daily run and the weekly review are separate. They work if you start them or turn on their schedule.

**You already have a vault?** Open its folder. Your files stay as they are. Foki adds the folder `.foki/` for its data and the folder `foki/` with notes. If your `CLAUDE.md` has a part for Foki, the app updates only this part. Agents use the structure of your vault. They can add and change notes there, so make a backup first.

**Your deals are notes already?** Foki shows each note with `type: deal` in its properties on the page "Deals". It reads `name`, `company`, `stage`, `value_eur` or `value`, `close_date`, `owner` and `next_step`. If you change the note, the page changes.

**More than one company?** Press the name of the vault at the top left. Each vault has its own tasks, goals, deals, tools and runs. One vault is open at a time, and agents and schedules work only for this vault.

**What stays outside of the vault**

These parts are in `~/.foki` on your computer: the list of your vaults, your models, your keys and sign-ins, the choice of what agents can use, and the sample data. A vault that you share or copy contains none of your keys. If you open a vault from another person, its runs do not start themselves before you turn them on.

**Good to know**

- After an update from version 1, Foki moves your data into the vault that you used. A copy of the old files stays in `~/.foki/before-version-2`.
- After an update from version 1.3 or older, turn on "Notes from your tools" in Settings, General, "This vault". The app does not start this agent without your choice.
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
| **Decide** | All proposals, one card at a time. A finished piece of work comes back as a card too, and it names the task that it follows from |
| **List** | Your to-dos and the results of agents. Write "Call Dana tomorrow 15:00", and Foki reads the day, deadlines, repeats, subtasks, tags and projects. |
| **Deals** | A small sales board. It shows when a CRM is connected, and an agent keeps it equal with your CRM. You choose its name and its stages. |
| **Documents** | A tab of Deals. Fill your Word templates with a client, products and prices, and send the PDF after your approval. Your decks and flyers are there too, to download or to send |
| **Numbers** | Your numbers with small charts, customers, marketing, a profit and loss table, your team and your OKRs. Press a number to see its history, its calculation and its source. |
| **Activity** | Reports, things that wait for other people, and a log of all decisions |
| **Settings** | Your company, runs, models, tools and your direction |

**Quick entry from each app.** Press Control, Option and Space (Control, Alt and Space on Windows). Write a task and press Enter, and an agent starts. You can also start a run there. The shortcut needs the Foki app and not only the browser.

**On your iPhone.** Swipe your cards, work on your to-do list, and look at your numbers and goals. The phone connects directly to your computer in the same network. It also works offline and sends your changes later. On the go, it can sync over an encrypted folder in your iCloud Drive. The app is not in the App Store. You build it with Xcode on a Mac: [how it works](docs/guide.md#foki-on-your-iphone).

![Foki on the iPhone: a card, the to-do list and the goals](docs/iphone.png)

**Files for an agent.** Drop files, pictures or a folder on a card, or paste a picture into the note. The agent reads them before it works. See the [guide](docs/guide.md#files-for-an-agent).

**Who pays, and who is on trial.** Connect a tool for payments, for example Stripe. Foki then lists each account with its plan, its payment and the day when the trial ends.

![The customers with their plan, their payment and the end of the trial](docs/customers.png)

**Offers and contracts.** Put your Word templates into the vault. Foki fills them with the client and counts the prices from your list. No model writes a price or a legal text. You get a Word file and a PDF, and the email waits for your approval. See the [guide](docs/guide.md#offers-contracts-and-files-to-send).

**Files in a report.** If an agent makes a PDF or a picture, the report and the card show it. Press it to open or download it.

**Your own shortcuts.** Open Settings, General, press the button of a shortcut and then press your keys. This works for the quick entry, for search, for each action on a card and for each page.

**One question for each card: who does it?** An agent, you or a person. You can change it at each time, and you can ask a person for an opinion before you decide.

**A setup for your company.** Connect your tools. An agent then starts itself. It reads your calendar, emails, CRM or invoices and changes nothing there. Then it suggests the stages of your sales, goals, regular runs and first tasks. It also names tools that are missing. You add, change or skip each suggestion. You can start again at each time in Settings, Company.

**Goals from your vision.** An agent drafts your vision and your goals for 10 years, 5 years and 1 year. Then it suggests objectives and key results that your tools can measure. A small "?" explains each word. You add, change or skip each one.

**Each card names its key result.** A card shows the number that the work must move, for example "Moves ARR, 412,000 EUR of 1,000,000 EUR". After the work is done, the app compares the value at the start with the value now and asks you: "Did it help?"

![Goals that an agent suggests from the vision](docs/suggest.png)

**Nothing waits without a next step.** For each open signature or answer you can open the document, let an agent write a reminder, or stop waiting. You also see the tasks and drafts that belong to it.

![Things that wait for other people, with a button for the next step](docs/waiting.png)

**Ask, and get the answer directly.** Press "Chat" in the field at the bottom. Foki reads your vault and your connected tools and answers in a conversation. If the answer leads to work, it proposes a task, and you decide who does it. Your chats stay on your computer.

**The board and the shares on one page.** The tab "Governance" shows decisions, meetings, virtual shares with their vesting, ESG and the duties to investors. It names each open point, and it stays on your computer. Foki also makes the monthly report to investors: it reads the files of the tax advisor, fills your P&L in Excel, makes a PDF and prepares the email. You check it and press Send.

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

## Website and code

An agent can change files in a repository on GitHub. It edits a copy and has no shell and no Git. Foki makes a branch, runs your check and opens the pull request. Nothing in Foki merges. See the [guide](docs/guide.md#website-and-code-changes).

## Share a vault

A private Git repository brings one vault to your colleagues or your other computers. You share by hand, or Foki shares each change by itself. Two versions come together field by field, and Foki asks you only if two people changed the same text. Private cards and keys stay on your computer. See the [guide](docs/guide.md#share-a-vault).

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

You do not copy a key. "Disconnect all" stops the access of all apps at once. The file `.foki/logs/connected-apps.log` in the vault shows each use. Claude on the web cannot reach Foki, because Foki runs only on your computer. The Linux app file cannot do this yet.

## Safety

- **Sending needs you.** The app sends an email, an invite or a Slack message itself, after you press the button. It waits 10 seconds, so you can undo it. A swipe and an invite ask you first. An agent never gets a function that the app knows as sending, signing or paying.
- **This check has limits.** The app looks at the names of functions. Look at the list of functions of a new server yourself.
- **Calendar events are an exception.** An event with guests sends an invite at once. If you turn on this function for agents, they can invite people without a card.
- **Your data stays in your vault on your computer.** Private cards are also in it, so think about this before you share a vault. The app has no telemetry, and you need no Foki account. Your model and your connected tools get the data that an agent sends to them.
- **Your keys** are in the folder `~/.foki`, in files with the names `secrets.json` and `mcp.json`. They are never in a vault. The files are not encrypted. On Mac and Linux, only your user can read them.
- **Your Claude Code settings also apply.** An agent with a Claude model can use what you allowed in Claude Code itself. The app blocks the send functions that it knows. Check your own permissions there.
- **The server** accepts only requests from your computer. Other websites cannot change data or start agents.
- **A connected iPhone** uses a second, encrypted door. It is off until you connect a phone. A phone can decide on cards and start runs. It cannot send a message, use a tool or change a setting. "Remove" in Settings stops its access.
- **Sharing a vault** and changes to a repository use Git and the GitHub sign-in on your computer. Foki does not store this sign-in.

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

The page is one HTML file without a framework. The iPhone app is in `ios/`, written in Swift without other packages. The server has two dependencies: the MCP SDK and the Anthropic SDK. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you send a change.

## Earlier names

The app had the name Steering until version 1.1 and the name Naucrates in version 1.2. The folders `~/.naucrates` and `~/.steering` and the variables `NAUCRATES_*` and `STEERING_*` still work.

## License

[MIT](LICENSE), made by [AskUI](https://www.askui.com). The license does not cover the names and the logos of AskUI and Foki.

Foki is an independent project. Anthropic, OpenAI, Google, Obsidian and the other companies named here do not make, check or support it. Their names belong to them. The app uses the names only to say what it works with.
