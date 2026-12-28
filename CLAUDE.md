# CLAUDE.md: Foki

A local app where a person approves the work of AI agents. Read `README.md` first.

## Layout

| Path | What |
|---|---|
| `app/index.html` | The whole page: markup, styles and one plain script |
| `app/shim.js` | Connects the page to the server: `window.claude` with `db`, `mcp`, `assets` and `settings` |
| `server/server.mjs` | Static files, JSON database, live updates, tool calls, agent runs, schedule |
| `server/settings.mjs` | `/api/settings`: setup, runs, models, MCP servers |
| `server/mcp.mjs` | Connections to MCP servers, with OAuth |
| `server/send.mjs` | Sends the email, the invite or the Slack message of an approved card |
| `server/find.mjs` | The search over all documents |
| `server/phone.mjs`, `server/qr.mjs` | The door for a connected phone, and the QR code |
| `ios/` | The iPhone app (Xcode project) |
| `server/vaults.mjs` | The list of the vaults, their settings, and the move from version 1 |
| `server/notes.mjs` | Reads the deals from the notes of the vault |
| `server/vault.mjs` | Writes notes about the data of the app into the vault: the folder `foki/` and one part of `CLAUDE.md` |
| `server/serve.mjs`, `server/bridge.mjs` | Foki as an MCP server for Claude and other apps |
| `server/code.mjs` | Changes in a repository: the copy, the branch, the check and the pull request |
| `server/agent.mjs`, `server/claude.mjs` | The agent for models with an API key: the OpenAI chat format, and the Anthropic format with the official SDK |
| `server/sample.mjs` | Invented sample data. In sample mode no agent starts and nothing is sent |
| `server/store.mjs` | The folder `~/.foki` with keys and sign-ins |
| `electron/main.cjs` | The window. It starts the server, or uses one that runs already |
| `prompts/_rules.md` | The rules that each run gets first. It describes the database |
| `vault/` | The Obsidian vault that a new vault gets as a copy. Only invented examples. Never put a real note here. |
| `config.default.json` | All settings with their defaults |

- Security headers: `FRAME` and `PAGE` in `server.mjs`. No page can frame the app, and the page loads nothing from other computers. Only pictures and PDF files open in the browser (`SHOW`). Other files download. Every change needs the same origin and JSON. Only the app page can use a tool (`sec-fetch-site`).
- A Claude run gets a deny list with `--settings` (`denied()`): locked functions and disconnected tools. The rules of the user in Claude Code cannot open them. `claudeLocked` in the config holds the names.
- `shown()` hides keys in an address or a command. Start a program with `launch()`, never with `spawn()`, because npm on Windows installs a `.cmd` file.

## Rules

- Never build a way around the approval. `locked()` in `settings.mjs` keeps functions that send, sign or pay off. Only the page can send (`sec-fetch-site`), and only after a click of the person.
- Phone: `server/phone.mjs` is a second HTTPS server, off at the start, only for phones that the person connected with a code. It has two addresses, `/pair` and `/sync`, and never passes a request on to the main server. The phone gets short copies (`view()`, `task()`, `figures()`) and can only approve, reject, change, file, finish, add, edit, delete, and ask for a Gmail draft (`draft`, `mailDraft()`). A card that sends something (`sends()`) needs the press on the computer. No tool, no setting and no number about a person (`meta/private`) goes through this door. The file `~/.foki/phone.json` holds the certificate and only the hash of a phone key. The app is in `ios/`: `Core.swift` has the data and the connection, and `npm run test:phone` tests it on a Mac.
- Phone far away: `look()` in `server/phone.mjs` and `Box` in `ios/Foki/Core.swift` use a folder in iCloud Drive: `Foki`, or `.foki/phone` in a vault. The phone chooses it (`Place`) and sends its name with each sync (`drive` or `drive:<path>`). `placeOf()` accepts only a path in iCloud Drive with one of these two ends: keep this check. The person turns it on in the iPhone app. Each side writes one file and reads the other one: `state.foki` from the computer, `phone.foki` from the phone. Both are AES-GCM with a key from the hash of the phone key, so `hash` in `phone.json` is a secret and never leaves the API. The changes go through the same `sync()` as over Wi-Fi: never add a second way to change data. `Saved.take()` ignores a copy that is older than the one on the phone.
- Offline on the phone: `Saved.queue` holds the changes. `edit()` keeps one change for each task, and `change()` changes a new task that still waits (`n` counts it). `apply(c, mine)` accepts a second change that is based on the last change of the same phone. A change for another vault stays on the phone (`later`).
- Cards that belong together: `from` on a card is the id of the task or the card that it follows from. The agent writes it (`prompts/_rules.md`). If it forgot it, `born()` and `grown()` in `server.mjs` set it, but only if one run worked on one card and no other run was active: never guess it from a title or a text. `tie()` files the finished one and notes the new card in `next`, one time for each, so "Back to the list" by the person stays. It never files a failed card. `trail()` in the page and in `phone.mjs` says why a card is back: change both.
- List on the phone: `Saved.parts()` and `Job.part()` in `Core.swift` have the rules of `tIn()` and `lMe()` in the page: change both. High priority is `rank` 1, and subtasks are `check`. "Delete" (`lDrop()` in the page, `delete` in `phone.mjs`) sets a task to `rejected` with `stopped: true` and removes no file. `Model.set()` is the one way to change a line, and `before` lets "Undo" bring back an older change that still waits.
- Goals on the phone: `state()` computes value, progress and history with `gnum`, `lowT` and `share`. They are copies of the functions in the page, and `npm test` compares `gnum`. Change both.
- The main server accepts only requests from this computer. The API never returns a key. Keep both checks.
- Never commit real data, names, tokens or keys.
- Keep `app/index.html` one file with a plain script.
- The run ids in `config.default.json` are the ids in the page (`TASK`, `DAILY`, `WEEKLY`, `FILL`).
- All data is in the vault, in `<vault>/.foki`. The app keeps nothing else. `inData()` in `server.mjs` gives a path in the open vault. Never keep such a path in a constant, because the person can open another vault.
- On this computer only (`~/.foki`): the list of the vaults, models, keys, sign-ins, and what agents can use. `IN_VAULT` and `IN_APP` in `vaults.mjs` say where a setting goes. All others are for one vault on this computer. A vault can come from another person, so it never decides about a program, an address of a model, a tool or a start. Keep this rule for each new setting.
- A run starts itself only if the person set its time and text on this computer (`starts`, `mark()`). If not, it has `held`, and `heldFlow()` in the page asks.
- `openVault()` changes the vault: not while a run is active. It closes the tools, loads the state again (`mount()`) and tells the windows to reload. Each change from the page has the header `x-vault`, so an old window cannot write into the new vault.
- A missing vault folder is never made again (`gone()`). The page shows `vaultGone()`.
- Deals: a note with `type: deal` is the source (`notes.mjs`). `readDoc()` and `listCol()` join it with `meta/deals`, and a change (`PATCH`) uses `rawDoc()`, so that no copy of a note goes into the database.
- `migrate()` moves the data of version 1 into the vault one time. It checks the copy, and the old files stay in `~/.foki/before-version-2`.
- Vault notes: `notes()` in `vault.mjs` makes the notes from the database, and `makeVault()` writes them after each change (`changed()`). It writes only in `foki/` and between `foki:start` and `foki:end`. Text below `END` belongs to the person. It never deletes a file, never writes a private entry, and skips a file without `END`. `fillDue()` in `server.mjs` starts the run `run-vault` after a new tool and one time on each workday, only with `vaultAuto`. The setup turns it on. An update of the app never does, because each run costs money.
- Tools: `toolList()` joins own servers and the tools of a Claude account into one list. `CAT` has the address and the mode (1 token, 2 own OAuth client). `quick()` chooses the way to connect. A disconnected tool is in `toolsOff` of the config: `policy()`, runs and sending leave it out.
- Tasks for a key result: `taskFor(g)` is the one form. It sets `goal`, `base` (the value of today) and `wait` (days until the check) on the task. `oEff()` compares the value at the start with the value now, or with the value on the day of the check. After that day the row asks "Did it help?", and the user decides (`oAsk()`). Never open the general dialog `flow()` from a key result.
- The key result of a card: `goalLine()` shows it on the swipe card. An agent writes `goalProposed` (an id or `none`), the user chooses `goal` with "Change" (`oAsk()`). `linkGoals()` in "Activities without a number" starts one agent task that writes only `goalProposed`. A new number clears `base` and `impact` (`oSet()`).
- Numbers in text: `gnum()` reads "300k", "1 million EUR", "1.200,50" and "0.125". `lowG(g)` says if a smaller number is better (`goals[].low`, or the words of the target). A new source sets `srcAt` (`srcNew()`), and older values do not show any more.
- `render()` must never stop because of a list beside the card: use `side()`. Agents write `meta/waiting`, so `wNorm()` cleans it. `cSig()` holds the fields that draw a card again. A live update never replaces text that the user wrote.
- `lUp()` returns false if the save failed. Then show no success message.
- A run: `begin()` starts it. An error before the start frees the run. `release()` sets a card that stays on `running` to `failed`. `serverLocked` in the config keeps the locked functions of own servers, so that `denied()` also knows them after a restart. New work waits if the run is active (`fire()` in the page).
- `meta/krhist` has one value for each day for the key results that the app reads or computes itself (`krSave()`). Only the app writes it.
- Changes: `asked` on a card holds all change requests, because an agent empties `note`. A note that asks for a harmless step is the approval for this step (`prompts/_rules.md`, "Work on the cards"). `draftOut()` makes a Gmail draft with `Send`/`draft` in `send.mjs`, without an agent. If this is not possible, the card goes to an agent with `act: "draft"`.
- Search: `server/find.mjs` is the one search, for the window (`/api/find`) and for `/mcp`. It reads all documents and understands days (`whenOf()`). A new kind of document goes into `build()` and into `fOpen()` of the page.
- Repositories: `repos` in the settings of this computer (`/repos/save`), never in the vault, because `check` is a command. A card with `repo` never goes to the normal agent: `codeCards()` takes it out of the run with the text that the person approved, and `code.mjs` does the work. The agent for the files has no shell, no Git, no tools and not the vault. The app makes the branch `agent/<card>-<title>` and opens the pull request with `gh`. Nothing merges, nothing writes to the base branch, and there is no force push: keep it so. A change in `.github` is refused, because a workflow can run with the keys of the repository before the merge. `prompts/repository.md` is the prompt. For a public repository it does not get `why`.
- `locked()` also holds functions that merge code, that write to a branch at once, and `exec` functions that do everything of a service.
- Foki in other apps: `server/serve.mjs` answers MCP at `/mcp`. The other app starts `server/bridge.mjs`, which reads the key from `secrets.json`, so nobody copies a key and the API never returns it. There is no function that approves, sends, signs or pays: keep it so. `foki_use_function` goes through `mayUse()` (`policy()` and `locked()`). Entries with `private` never go to another app. `FOKI_INSIDE` and the deny rule `mcp__foki` keep the app out of its own runs.
- Key results: `goals[].src` is `hand`, `agent` or empty with a `tile`. `measureFlow()` is the one way to set it. If the key result has a `rule`, it recommends to count with this rule (`measureNow()`). `offT()` finds a tile that shares no important word with the key result: the row then asks, until the person says that the number is right (`tileOk`). An accepted suggestion without a value starts its measurement at once (`measureTask()`).
- The field "Write what you need" (`#dock`) is one field for all pages. It stays at the same place at the bottom, and it lies over the page. Do not build a second field for new work on a page. "+" adds a file, and the text on the right changes who does it. `lAdd()` saves.
- One press: each action needs one press, and the way back is "Undo" on the message (`toast()`). A step that nobody can take back (a message, a run) uses `hold()`: it waits 10 seconds, shows "Undo", and writes nothing before that. A swipe, an arrow key and an invite ask first.
- Give to a person: `giveRow()` shows the names, `giveTo()` holds the Slack message, `giveFlow()` is the panel with all choices, `doAsk()` sends. A private task always opens the panel first.
- A dialog with more than one value is one form (`step({fields})`).
- The server sends the version of `app/` over `/api/events`. An open window loads itself again when nothing is open.
- Company: `drawCo()` is the tab "Company" of Settings. `coLearn()` makes a task with the type `Suggest` and `setup: true`. The agent reads the tools and writes suggestions into `meta/setup` (stages, runs, tasks, missing tools) and goals into `meta/suggest`. Only the app writes `meta/company`. `suPut()` adds one suggestion and returns its Undo. `coUse()` puts the stages into `DORD`, and the name of the sales page into the sidebar. Never write a stage, a role or a tool of one company into the code: it belongs in `meta/company`.
- Who does it: each open card has 3 choices: an agent (`toAgent()`), the user (`toMe()`) or a person (`giveFlow()`). The field at the bottom has the same choices. Use these words and no others. "Approve", "Ask for changes" and "Reject" are only for the work of an agent. A card for the user has "I did this", "An agent does it" and "Drop it". A person gives an opinion, never an approval. `taken: true` on a card means that the user does it: it shows on the List and not in Decide.
- Quick entry: `electron/main.cjs` opens the page with `?quick=1` in a small window with a global shortcut (`quickKey` in the config, `globalThis.fokiQuick`). `quickRow()` in Settings, General sets it: the user presses the keys (`keyOf()`). `qDraw()` shows one list: who does the text, and the runs that can start. The window stays loaded. It hides when the page changes its title (`qHide()`). Work of the main window (`krSave()`, `record()`, `check()`) must not run there (`QUICK`).
- Swipe: the card behind the first one (`#p1`) is a copy of `#card` with the real next card. `ghost()` fills it with `show()`: while `GH` is set, `$()` finds the parts of the copy. So `show()` must reach each part with `$()`. `flyOff()` moves a card out, and `render()` then puts the next one in its place without a movement. `peek()` moves the cards behind. Do not set a CSS variable on `#stage` for each movement, because the browser then calculates the whole card again.
- Shortcuts: `SHORT` in the page is the one list of the shortcuts inside the app (id, name, default, action). `keyHit()` finds the action of a key press, and `recBtn()` records new keys. Only changed ones are in `keys` of the config. Never compare a key with a fixed letter in a new handler, and never show a fixed key in a text: use `keyNow()` and `keyText()`. `keyOf()` reads the layout of the keyboard, because the code `KeyY` is the letter Z on a German keyboard. With `more`, `recBtn()` remembers each key of a combination, held or one after the other.
- Vaults in the page: `drawVsw()` is the name at the top left, `vaultFlow()` opens another vault, `vaultRows()` is the list in Settings, General. `globalThis.fokiPick` in `electron/main.cjs` opens the folder window of the system. In a browser, the person writes the path.
- List: `tParse()` between the marks `/*tparse*/` reads days, deadlines, repeats, steps, tags and projects from a text. It takes only clear words, and the self test runs it. It is for tasks of the person (`lwho` is `me`, quick entry) and never for a task of an agent. `tIn()` says in which part of the list a task shows, `tEdit()` draws the details, `tKeep()` saves them, `tNext()` makes the next task of a repeat, and `tRemind()` shows the reminder one time (`reminded`). Fields that are not set stay hidden.
- Goals: `meta/direction` has `vision`, `y10`, `y5` and `end`. `end` is the goal for 1 year. It keeps its old name, because key results use it (`obj: 'end'`). `okrView()` draws all parts. `HELP` has the text for each small "?" (`helpB()`, `helpX()`). A new word in the page needs an entry there.
- Deals: `dealOn()` says if the page shows in this vault. It shows only if a CRM is connected in this vault (`crm()` in `settings.mjs`), and `noDeals` hides it. Connections belong to one vault. Only the tools of a Claude account are shared, and they count if this vault uses them.
- Numbers: a press on a number opens `nOpen()`: the change over time, what is behind it (`more`), the calculation (`f`), the source (`s`), the day (`at`) and links (`nLinks()`). An entry without a source has no value for the user. `nPeople()` shows people with a quota, `nTree()` the org chart.
- Accounts: the block `accounts` in `meta/numbers` shows customers one by one (`nAccounts()`, `nAccount()`): who pays, who is on trial, and when it ends. `accWhen()` counts the days from today, so the stored text never says "in 3 days". Red only with `late`. An agent writes the block from the payment tool. The use of an account (`used`, `stats`) needs an ID that both tools have, and permission: see "Usage for each account" in `prompts/_rules.md`.
- Private numbers: `meta/private` holds numbers about single people. `nMerge()` puts them into the section with the same id. Git ignores the file (`ignore()` in `vaults.mjs`), `vault.mjs` does not copy it into a note, and `find.mjs` marks it `private`, so no other app gets it. Keep all three.
- Suggestions: `startSug()` makes a task with the type `Suggest`. The agent writes only into `meta/suggest`. `sugAdd()` writes the accepted ones into `meta/direction`.
- The app had the name Steering until version 1.1 and Naucrates in version 1.2. `store.mjs` and `main.cjs` still accept the folders `~/.naucrates` and `~/.steering` and the variables `NAUCRATES_*` and `STEERING_*`.
- If you change a field of a document, change `prompts/_rules.md`, `server/sample.mjs` and the page together.

## Design

- White, soft grey and black. No accent colour. Red only says that something is late or wrong.
- The sidebar has 6 pages. A new part becomes a tab of a page. All pages use the same frame.
- Waiting: each entry of `meta/waiting` has a next action (`wActs()`): open the page (`wUrl()`), remind (`wRemind()` makes a task with the field `wait`, the agent writes the email, the user sends it) and stop waiting (`meta/waitoff`, only the app writes it). Never show an entry without an action. The rules for the agent are in `prompts/_rules.md`.
- List: the tabs "To do" and "Results" (`ltab`). Open work and finished results never show together. "File" puts a result away.
- Reading: a list shows one line for each entry (`trow()`, `runRow()`), with a sign for the state (`mark()`) and the first sentence of the text (`brief()`). The full text opens on demand (`fold()`, `openItem()`). Never print a full result in a list. A closed part must not hide a risk, a failure or a point against a proposal: name it on the row or keep it open.
- Numbers over time are small charts (`dayBars()`, `runDots()`), without axes. Days that somebody waits are a bar.
- One main action for each page or card. Use the CSS variables.
- The page "Decide" shows one large card. Right approves, left rejects: with the mouse, a trackpad, the arrow keys or the buttons. Enter accepts, also from the note (`enter()`). An empty page "Deals" says why and has one button that reads them (`dEmpty()`). A finished card never asks for a note. The green is only for the logo.
- Texts are short sentences in the active voice. Each part works in light mode, in dark mode and at 375 px.

## Test

`npm run test:phone` tests the connection code of the iPhone app (Mac with Xcode only). `npm test` starts a server with an empty test database. It does not touch your settings or your data.
