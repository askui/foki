# Steering

One list where you approve the work of your AI agents.

Agents propose work as cards. You approve, reject or add context. An agent then does the approved work and reports the result. The app runs on your computer, with your own model and your own MCP servers.

![The page Decide with cards that wait for a decision](docs/decide.png)

## What it does

- **Decide.** Each proposal is one card: what happens, why, and the exact text that goes out. You can change the text. In focus mode, you drag a card to the right to approve and to the left to reject.
- **List.** Write what you need. An agent does it, or it stays on your own list.
- **Deals.** A small sales board. If you connect a CRM, an agent can keep both equal.
- **Numbers.** Your numbers with small charts, a profit and loss table, and your OKRs with the progress of each key result.
- **Activity.** Reports, things that wait for other people, and a log of all decisions.
- **Runs.** A daily run, a weekly review and your own runs. You start them by hand or with a schedule.

![An open card with an email that waits for approval](docs/card.png)

![The numbers with the progress of each key result](docs/overview.png)

## Install

Download the file for your system from the [latest release](https://github.com/askui/steering/releases/latest).

| System | File |
|---|---|
| Mac with Apple chip | `Steering-<version>-mac-arm64.dmg` |
| Mac with Intel chip | `Steering-<version>-mac-x64.dmg` |
| Windows | `Steering-<version>-win-x64.exe` |
| Linux | `Steering-<version>-linux-x86_64.AppImage` |

The apps are not signed with a developer certificate yet, so your system shows a warning at the first start.

- **Mac:** Open the app one time and close the warning. Then open System Settings, "Privacy & Security", and press "Open Anyway".
- **Windows:** Press "More info" and then "Run anyway".
- **Linux:** Make the file executable: `chmod +x Steering-*.AppImage`.

You can also start it from the source code. You need [Node.js](https://nodejs.org) 20 or newer.

```sh
git clone https://github.com/askui/steering.git
cd steering
npm install
npm start
```

`npm start` opens the app in your browser. `npm run app` opens it in its own window.

## First start

You can look at the app with sample data first. The sample data is invented. In this mode no agent starts and nothing is sent.

The setup then asks for 4 things:

1. **Your name.**
2. **A folder for agents.** The default is `~/Steering`. An agent works in this folder and keeps its notes there. An existing folder with notes also works.
3. **A model.** See the next section.
4. **Tools.** You can connect them later.

## Models

| Model | What you need |
|---|---|
| Claude | [Claude Code](https://code.claude.com/docs/en/setup) on this computer. The app uses your sign-in there. |
| Each model with the OpenAI chat format | An address, a model name and an API key. Examples: OpenAI, Google, Mistral, OpenRouter. |
| Each model with the Anthropic format | An address, a model name, an API key, and Claude Code on this computer. |
| A local model | Ollama or LM Studio. The model must be able to use tools. |

You can choose another model for each run.

## Tools

Open Settings, "Tools". The page has two lists: the tools that are connected, and more than 30 tools to explore.

![Connected tools and tools to explore](docs/tools.png)

- **Connect:** press "Connect". Most services, for example Notion, Linear, Sentry or PostHog, open their sign-in page. GitHub needs a personal access token.
- **Services without a direct sign-in**, for example Gmail, Slack or HubSpot: the app shows the possible ways. You can use Zapier, a Claude account or your own OAuth client.
- **Your own MCP server:** paste an address, a command or a JSON configuration.
- **Choose what agents can do:** open a tool. One switch turns on reading, one turns on changes, and one turns on deleting and sharing. You can also choose single functions.
- **Disconnect:** agents cannot use the tool any more. Your choice of functions stays for the next time.
- **Delete:** the app also deletes the connection, the sign-in and your choice of functions.

The switch "Let agents act" turns on all functions of all tools, except the ones that send, sign or pay.

## Key results

Each key result shows its progress. If a number is missing, press "Measure it" and choose a way:

1. Use a number that is already on the page Numbers.
2. Let an agent measure it. You choose the tool and say what counts.
3. Enter the number yourself. The page asks for a new number after 7 days.

![The OKRs with the progress of each key result](docs/okr.png)

## Safety

- An agent never gets a function that the app knows as sending, signing or paying. The app checks names and descriptions, so look at the list of functions of a new server yourself.
- The app sends an email, an invite or a Slack message itself, after you press the button and confirm. Email and invites need Gmail and Google Calendar in your Claude account.
- A calendar event with guests sends an invite at once. If you turn on this function for agents, they can invite people without a card.
- The server accepts only requests from your computer.
- Your keys are in one file on your computer, `~/.steering/secrets.json`. On Mac and Linux, only your user can read it. It is not encrypted. The page never gets a key back.
- The app has no telemetry and no account. Your model and your connected tools get the data that an agent sends to them.

An agent can make mistakes, and text from an email or a web page can try to mislead it. Give agents only the folders and the tools that they need.

## Files

| Path | Content |
|---|---|
| `~/.steering/config.json` | Your settings. They override `config.default.json`. |
| `~/.steering/mcp.json` | Your MCP servers |
| `~/.steering/secrets.json` | Keys and sign-ins |
| `~/.steering/data/db` | The database. One document is one JSON file. |
| `~/.steering/prompts` | The instructions of your own runs |
| `~/Steering` | The folder for agents |

Set `STEERING_HOME` to use another place than `~/.steering`.

To change the instructions of a run of the app, copy its file from `prompts/` to `~/.steering/prompts/`. The app then uses your copy.

## How it works

```
 page (app/index.html)  <->  local server (server/)  ->  agent (Claude Code or server/agent.mjs)
                                   |                         |
                             JSON files  <-------------------+
```

The page writes your decision into the database. The server starts an agent with the rules in `prompts/_rules.md` and the documents that changed. The agent changes the JSON files, and the page shows each change at once.

The page is one HTML file without a framework. The server has one dependency: the MCP SDK.

## Development

```sh
npm test        # starts a test server with an empty database and checks the main functions
npm run dist    # builds the installer for your system
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you send a change. Report a security problem as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE), made by [AskUI](https://www.askui.com). The license does not cover the name and the logo of AskUI.
