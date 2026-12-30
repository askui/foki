# Guide

- [First start](#first-start)
- [Your company](#your-company)
- [Files for an agent](#files-for-an-agent)
- [Tools](#tools)
- [Website and code changes](#website-and-code-changes)
- [Your list](#your-list)
- [Cards that belong together](#cards-that-belong-together)
- [Objectives and key results](#objectives-and-key-results)
- [Runs](#runs)
- [Numbers](#numbers)
- [Give work to a person](#give-work-to-a-person)
- [Waiting](#waiting)
- [Offers, contracts and files to send](#offers-contracts-and-files-to-send)
- [Tests with AskUI Desktop](#tests-with-askui-desktop)
- [Foki on your iPhone](#foki-on-your-iphone)
- [Changes and drafts](#changes-and-drafts)
- [The vault](#the-vault)
- [Share a vault](#share-a-vault)
- [Shortcuts](#shortcuts)
- [Files](#files)

## First start

The setup asks for 3 things:

1. **A vault.** Open a folder with notes that you have, or create a new vault. After you connect a tool, an agent fills it.
2. **Your name.**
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
| Stages of your sales | The sales page shows with these columns and this name |
| Goals | They go to "Direction", with a source for each number |
| A regular run | It starts at the time that the suggestion shows. Each run uses your model |
| A first task | It becomes a card in Decide. An agent starts after you approve it |
| A missing tool | The page "Tools" opens with this tool |

The suggestions get better with each connected tool. Without a tool, it uses your website and your answers only. You can write everything yourself on the same page.

## Files for an agent

An agent often needs a picture, a document or a folder to do its work well.

- **On a card:** press "+" beside the note, or the folder. You can also drop files and folders on the card, or paste a picture into the note. Then press "Something is wrong", "Ask for changes" or "Approve". The agent reads your files first.
- **On a new task:** do the same in the field at the bottom.
![A card with 3 files for the agent below the note](files.png)

- One card takes up to 100 files, each up to 32 MB. Foki stores a copy in your vault. Hidden files in a folder stay out.
- A HEIC photo of an iPhone becomes a JPEG copy on a Mac, so that you and the agent can see it.
- Files that you add to a card never go out with an email. If you want to send one, write it in the note.
- A card that changes a repository takes no files.
- With Claude Code, agents see pictures and PDF files. An agent of a model with an API key reads only text files.

## Tools

Open Settings, "Tools". The page has two lists: the connected tools and the tools to explore.

- **Connect:** press "Connect". Most services, for example Notion, Linear, Sentry or PostHog, open their sign-in page. GitHub needs a personal access token.
- **Connect for agents:** the PostHog connection of a Claude account has one function for everything, also for changes. Agents cannot use it. This button adds a sign-in that only reads.
- **Services without a direct sign-in,** for example Gmail, Slack or HubSpot: the app shows the possible ways. You can use Zapier, a Claude account or your own OAuth client.
- **Your own MCP server:** paste an address, a command or a JSON configuration.
- **Choose what agents can do:** open a tool. One switch turns on reading, one turns on changes, and one turns on deleting and sharing. You can also choose single functions.
- **Disconnect:** agents cannot use the tool any more. Your choice of functions stays for the next time.
- **Delete:** the app also deletes the connection, the sign-in and your choice of functions.

The switch "Let agents act" turns on all functions of all tools, except the ones that send, sign or pay.

Email and invites from the app need Gmail and Google Calendar in your Claude account.

## Website and code changes

An agent can change files in a repository on GitHub, for example a text on your website. You get a pull request. Only you merge it.

1. Install the GitHub command line `gh` and run `gh auth login` in a terminal. Foki uses this sign-in and stores no key.
2. Open Settings, General, "Repositories" and add `owner/name`. If you want a check before each pull request, write its command, for example `npm ci && npm run build`. The check runs code of the repository on your computer.
3. Write what you need, for example "Change the headline of the pricing page to ...", or approve a card of an agent.

- **What happens:** Foki gets a fresh copy of the files. An agent edits only these files. Foki makes a branch, runs the check and opens the pull request. The link is on the card.
- **The check fails, or the agent has a question:** nothing goes to GitHub, and the card tells you why. Write the answer and press "Try again".
- **You want another change:** press "Something is wrong" on the card and write it. The change goes into the same pull request while it is open.
- **What Foki never does:** it does not merge, it does not write to your main branch, and it refuses changes in `.github`.

## Your list

The field at the bottom always makes a new task. On Decide it is closed while a card shows: press "New task" to open it. For the card itself, use the note on the card.

Write a task in the field at the bottom and choose "I do it". Foki reads the day, the deadline and more from your words, in English and in German. Above the field you see what it understood. Press a part to keep it as normal text.

| You write | Foki makes |
|---|---|
| Call Dana tomorrow 15:00 | Tomorrow, with a reminder at 15:00 |
| Send the offer by Friday | A deadline on Friday |
| Pay the rent every month on the 1st | A task that comes again |
| Read the report this evening | Today, in the part "This evening" |
| Learn to sail someday | A task in "Someday", out of the way |
| Shopping: milk, bread, eggs | A task with 3 subtasks |
| Print the poster #marketing +Fair | A tag and a project |

![The list with the parts High priority, Today and Upcoming](list.png)

- The list shows High priority, Today, This evening, Any time, Upcoming and Someday. A task with a high priority for a later day stays in Upcoming until its day. A part shows only if it has a task. The number in the sidebar counts only work that you can do now.
- **Drag a task** with the mouse to give it another place. In another part, it also gets the day or the priority of that part. While you drag, the bottom of the page shows Today, This evening, Tomorrow, Any time and Someday. Escape stops the drag. A new task shows at the top of its part.
- A task with a deadline comes to Today on the day of its deadline.
- Open a task to see its details: notes, priority, day, deadline, repeat, subtasks, tags and project. Foki saves each change at once.
- **Subtasks:** write in "Add a subtask" and press Enter for the next one. Click a subtask to change its text. Backspace takes an empty one away, and the arrow keys go up and down. If you paste a list, each line becomes a subtask.
- "Delete" takes a task off the list. It stays under Results, "Filed and older", and "Put it back" opens it again.
- "Done" on a repeated task makes the next one. "Undo" takes both back.
- Reminders work while Foki is open.

## Chat

Press "Chat" in the field at the bottom, write your question and press Enter. Foki answers directly. "C" opens a new chat, and "Chats" in the sidebar has the earlier ones.

- **What Foki knows:** it reads your vault, your cards, your goals and your numbers. It uses the functions of your connected tools that you turned on in Settings, Tools.
- **Files:** add files with "+", or drop or paste them. Foki also reads Word, Excel and PowerPoint files.
- **Link a folder:** press the folder button. Foki reads the files at their place, and it does not copy or change them. It never reads hidden files and keys. A link belongs to one chat.
- **New documents:** ask for a Word, PDF, Excel, PowerPoint, text or calendar file. It shows below the answer, to open or download. "Save in the vault" puts it into a folder of your vault, and it never replaces a file.
- **Web and model:** "+" also turns on the web search and changes the model of this chat. The web search needs Claude Code. It sends the search words to the search service.
- **Right-click:** a chat has "Rename" and "Delete". A message has "Edit" and "Copy". If you edit a message, Foki answers again, and "Undo" brings the old messages back.
- **Work:** if the answer leads to work, Foki proposes a task. "An agent does it" starts an agent, and "I do it" puts it on your list.
- **Limits:** a chat cannot change a file in your vault, and it cannot send, sign or pay. It can use the other functions that you turned on, for example to make a calendar event.
- **Stop:** "Stop" ends an answer. The text so far stays.

Your chats stay on this computer, in `.foki/db/chats/`. Git, the phone and other apps never get them. The model that answers is the model for agents in Settings, Models. It gets the messages of the chat and the text that it reads.

## Cards that belong together

An agent sometimes finishes one task and prepares the next step as a new card. Foki links the two:

- The new card says "Follows from your task" and has a link to the first one. The finished task leaves Decide, because the new card is its next step. You find it in the List under Results, "Filed and older".
- A card that comes back says why: "Result" with the day of your approval, "Version 2" with the change that you asked for, or "Not finished" if the agent needs you.
- If one task leads to several cards, each card has the same link.

## Objectives and key results

Open Settings, "Direction", or the tab "OKR" on Numbers. Press "Start the draft". An agent reads your vault and your connected tools. It drafts what is missing: the vision, the goals and up to 3 objectives. You can also write each part yourself.

| Part | Meaning |
|---|---|
| Vision | The change that your company wants to make. It has no date and no number |
| 10 years | The direction. It can be bold |
| 5 years | The half way |
| 1 year | A number and a date. Agents plan with this goal |
| Objective | What you want to reach in the next months |
| Key result | A number that shows if you reach the objective |

A small "?" beside each word explains it with an example. "Let an agent draft it" writes only this part.

- Each key result has the value of today, a target, a source and a rule for what counts.
- If you add a suggestion that has no value yet, an agent measures it at once.
- If you choose a number that may count something else, the key result says so and offers the better source.
- You add, change or skip each suggestion. "Use all" takes all of them, and "Undo" takes them back. Nothing changes before you add it.
- "Suggest objectives" asks an agent for new objectives with key results. It uses your vault, your numbers, earlier results and all connected tools, and it names the facts behind each one.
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

A schedule belongs to a vault and to a computer. If the time or the text of a run changed outside of the app, the schedule is off on this computer. Press "Turn on the schedule" to read the text and turn it on.

To change the instructions of a run of the app, copy its file from `prompts/` to `~/.foki/prompts/`. The app then uses your copy.

## Numbers

Press a number to see what is behind it: the change over time, the calculation, the source and the day of the value. A button opens the tool or the note that it comes from. "Ask an agent about it" writes the question into the field at the bottom.

If a chart has no value for a week that is over, the page says it and offers "Refresh the numbers". If agents have no way to read the tool behind it, the page offers to connect it. The daily run gets the same list, and its brief names each number that stays old.

If a tool for payments is connected, for example Stripe, the tab "Customers" lists each account: who pays, who is on trial, and in how many days the trial ends. Press an account to see its plan, its last payment and the source. The daily run updates the list.

![The tab Customers with the accounts](customers.png)

The tab "Team" shows the org chart and the quota of each person. Press a person to see the deals or meetings behind the quota. The quota is private: Foki keeps it in `.foki/db/meta/private.json`. Git ignores this file, and no note and no other app gets it.

## Governance

The tab "Governance" in Numbers is one page for the board, the investors and the shares. Open Settings, General and press "Set up" at "Board, shares and ESG". An agent then collects the data from your connected tools, for example your cloud drive, your notes and your tool for signatures. "Update" starts it again.

- **Open points:** the page names each step that is open. Examples are a missing signature, minutes that nobody signed, a report that is due, or no date for the next meeting. Press "An agent does it" to let an agent prepare it. Press the line to do it yourself, to open the document or to say that it is done.
- **Virtual shares:** Foki counts the vested shares of each person and the free part of the plan. It uses the dates of each signed offer.
- **Valuation, decisions, meetings, ESG, duties and documents** are groups. Each line opens the details and the document.
- **Templates:** put Word files into a folder of your vault and write each field as `{{name}}`. The agent writes the folder into the data (`templates`). Foki fills in what it knows, for example the board, the free shares or the vesting table, and you download the file. A row with `{{item}}` repeats: with `{{item_vested}}` for each month of the vesting, with `{{item_shares}}` for each shareholder, and else for each person with a vote.

The page is private. Its data is in `.foki/db/meta/governance.json`. Git ignores this file. No note, no phone and no other app gets it. If you work on two computers, copy the file yourself.

### Monthly report

Foki makes the monthly report to your investors from the files of your tax advisor. No model writes a number.

1. Foki looks in Google Drive for the files of the month. You can also add them yourself. A file of another month is refused.
2. Foki reads the numbers and compares the sums. If a sum is wrong, there is no report.
3. You check the recurring revenue of each account and write three short texts.
4. Press "Make the report and the email". Foki fills your P&L in Excel, makes a PDF, and puts the email with both files into Decide. It goes out only after you press Send there.

You can use your own PDF in place of the one from Foki. The files are in a folder of your vault that Git ignores.

The setup is the file `.foki/db/meta/reportset.json`. It names your files, the cells of your Excel template, the checks and the recipients. `scripts/test-report.mjs` has a small example with invented data.

Foki does not check if a document is legally correct. Ask a lawyer before you use a new template.

## Give work to a person

Open a task and press a name. The app sends a Slack message in your name after 10 seconds. "Undo" stops it. "Change" opens the text, the date and the list of all people.

"Add a person" finds a colleague in your Slack by name. Without a connection to Slack, you can write the member ID.

Swipe a card up to see it later. It comes back on the next workday at 08:00. The button "Later" and the key L do the same. The message has "Undo" and "Another time". A long card scrolls first: swipe up again at the end of its text. All cards for later are in Activity, Later. The key G opens the list of people.

## Waiting

Activity, "Waiting" shows what waits for another person.

Below each entry you see its tasks and cards, with their state. A black dot means that something is still going on, for example an agent works on it or a draft waits for you. Press a line to open the task.

If the app made a draft in Gmail, it asks Gmail every 10 minutes what happened with it. If you schedule the draft in Gmail, the line shows when it goes out. If you send it, the line shows that too. The app only reads this. It works with the Gmail connection of your Claude account.

- **Open** goes to the document or the email.
- **Remind** starts an agent that writes an email. It comes to Decide. You read it and send it.
- **Stop waiting** hides the entry. You can show hidden entries again.

## Offers, contracts and files to send

The tab "Documents" is on the page Deals. Without a CRM, "Documents" has its own place in the sidebar after the setup.

### Set it up

1. Press "Set up" and choose three folders in your vault: files to send, Word templates, and documents for clients.
2. Put a Word file into the folder of the templates. Write each field as `{{name}}`. Foki knows some names, for example `{{client_name}}`, `{{client_street}}`, `{{client_city}}`, `{{contact}}`, `{{date}}`, `{{start}}`, `{{end}}`, `{{term_months}}`, `{{ref}}`, `{{rev}}` and `{{total}}`. Each other name becomes a field of the form.
3. A line that starts with `{{?name}}` goes away if this field is empty.
4. For products, make one row in a table with `{{item}}`, `{{item_text}}`, `{{item_qty}}`, `{{item_price}}` and `{{item_amount}}`. Foki repeats the row for each product.

The price list, the names of the templates and the discounts are in the document `meta/docset` of your vault. An agent can write the first version for you. After that, you change prices with "Price list".

### Make a document

1. Press "New document". Choose the client and the kind of document.
2. Foki fills in what it knows and shows where each value comes from. An empty field stays empty. "An agent finds the details" looks for them and gives suggestions with a source.
3. Write the quantities. Foki counts the prices and the discounts from your list. A price that you write yourself has a dotted line.
4. Press "Make the document". You get a Word file and a PDF in the folder of the client.
5. Press "Send to the client". The email with the PDF becomes a card in Decide. It goes out only after you approve it.

Foki needs Microsoft Word or LibreOffice for the PDF. On a Mac, Word asks one time for access to a folder. Press "Select" and then "Grant Access".

A document that you sent does not change any more. "New revision" makes the next one and shows what changed. "Add the signed PDF" stores the signed file next to it. Foki never signs.

### Files to send

"To send" shows your decks and flyers. Choose one or more, then press "Send" or "Download". If you connect a page in Notion, "Get the latest from Notion" gets the files of this page, also files that the page links in Google Drive. A file that you changed in the vault stays. Foki then shows that Notion has another version, and you choose.

A repository can also build a deck for a client with GitHub Actions. It then shows below "New document". The entry is in `builds` of `meta/docset`.

### Files in a report

If a report or a result names a file of your vault, the file shows at the top. Press it to open or download it.

## Tests with AskUI Desktop

[AskUI Desktop](https://www.askui.com) tests a website or an app like a person: an agent looks at the screen and uses the mouse. Foki can show the results.

1. In AskUI Desktop, open Settings, "CLI & MCP", and turn on MCP.
2. In Foki, open Settings, "Tools", and press "Connect" at AskUI Desktop. Foki shows this entry on a Mac with AskUI Desktop. On other systems, add your own MCP server with the command `askui` and the argument `mcp`.
3. Open Activity, "Tests". The tab is there after the connection.

The tab shows the last run of each test plan. Tests that did not pass are on top. The small bars are the last runs of a test, and red means "failed".

- **Run now** starts a test plan. You have 10 seconds for "Undo".
- **Press a test** to read what happened. If it did not pass, an agent can look at it, or you put it on your list.
- **A fixed time:** make a trigger in AskUI Desktop. AskUI Desktop starts the tests, not Foki. It must be open at this time.
- **The daily run** gets the tests that did not pass, and proposes the repair as a card.

Agents in Foki only read the tests. They cannot start a run and cannot change a test, because a run can use the whole computer. Foki reads the results from the AskUI project and does not copy them into your vault.

## Foki on your iPhone

The app shows your open cards, your tasks, your main numbers and your goals. You swipe cards, write tasks and get reminders. Agents, tools and settings stay on the computer.

![A card, the to-do list and the goals on the iPhone](iphone.png)

**Install it.** You need a Mac with Xcode, because the app is not in the App Store.

1. Open `ios/Foki.xcodeproj` in Xcode.
2. In Xcode, Settings, Accounts, sign in with your Apple account.
3. Select the target "Foki", then "Signing & Capabilities", and choose your team. If Xcode says that the bundle identifier is not available, write your own one.
4. Connect the iPhone with a cable, choose it at the top and press Run. On the phone, turn on the developer mode if iOS asks for it.

With a free Apple account the app stops after 7 days. Then press Run again. With the Apple Developer Program it works for one year.

**Connect it.** In Foki on the computer, open Settings, General, and press "Connect a phone". Scan the code with the app. Allow "Local Network" on the phone. If macOS asks about incoming connections for Foki, allow them.

- **Same network:** the phone talks to your computer directly and encrypted, in the same private network. All other devices stay blocked.
- **Offline:** the phone keeps a copy. You can decide, write tasks, change them, finish or delete them, link them to a goal, and enter the number of a goal. The changes wait on the phone.
- **To do:** the same parts as on the computer. Press a task: it opens in its place in the list. There you change its title, note, subtasks, day, priority and deadline. Press beside it or "Done" to close it. Hold a task and drag it to give it another place. While you drag, the bottom shows High, Today, Evening, Tomorrow, Any time and Someday: drop the task there to move it, also into a part that is empty. It saves by itself. Swipe a task left to delete it, right to give it a high priority. "Undo" shows at the top for 6 seconds.
- **Decide:** swipe right to approve, left to reject and up for later. A card for later comes back on the next workday.
- **Next step:** if a finished card needs one more thing, press "Next step" and write it, for example "Send this to Dana by email". An agent does it with the result and its files, and the finished card goes to the results. The new card shows what it follows from. An email goes out only after you approve it on the computer.
- **Questions:** if an agent needs an answer, the card shows the full question and a field below it. Write the answer and press the arrow, or swipe right. The question stays visible while you write. The agent gets the question and your answer.
- **Files:** a card shows its PDF files, pictures and other documents. Press one to read all pages or to share it. A file can have up to 20 MB, or 8 MB over iCloud. Files in a folder with "confidential" in its name open only on the computer. The phone deletes a file after its card is closed.
- **New task:** press "+" at the top right on each page, also on Decide. Write the title and the notes, and choose the day, the deadline, the goal and who does it.
- **Clients and deals:** both are at the top of Numbers. Clients come from the accounts of the page Numbers, and deals show if a CRM is connected. Press one to see its details, or to give an agent a task about it.
- **Runs:** open More and press "Start". The run works on your computer. If your computer is away for more than an hour, it does not start.
- **Notifications:** one time each day, the phone shows your open tasks for the day. A task with a time has its own notification. You set the time in More, or turn it off. The phone plans them itself for 7 days, so open the app at least one time each week. It cannot tell you about a new card while the app is closed.
- **On the go, over iCloud:** in the app, open More and turn on "Sync over iCloud". Choose your vault, if it is in iCloud Drive, or choose "iCloud Drive" itself. Press "Open". Then open the app one time in the same Wi-Fi as your computer. From then on, the phone and the computer leave encrypted files there: in a vault in the hidden folder `.foki/phone`, else in a folder "Foki". Only these two can read them. Your computer must be on, with Foki open, to take the changes. If it is off, they wait. macOS can ask if Foki may use iCloud Drive: allow it.
- **Goals:** press a key result to see its progress, its source and the work for it.
- **Changed cards:** if a card changed on the computer in the meantime, your decision does not count and the card comes back.
- **Messages:** a card that sends an email, an invite or a Slack message needs the button on the computer. For an email, the phone has "Draft in Gmail": an agent makes the draft, and you send it in Gmail.
- **Numbers:** a short list for each part of the page Numbers. Press a number to see its source. Numbers about single people stay on the computer.
- **A lost phone:** press "Remove" in Settings, General. The phone gets nothing from then on. The copy on it stays encrypted while the phone is locked, and the app deletes it at the next contact.

## Changes and drafts

- **Ask for changes:** the agent changes the card and shows it again. If your note asks for a step that sends nothing, for example "make a draft in Gmail", the agent does it at once. The card keeps all your notes, so the agent sees what you asked before.
- **Draft in Gmail:** on each email card, this button makes the draft in a few seconds, in the same email thread and with the files. The app makes it itself, without an agent. You send it in Gmail. If Gmail is not connected in your Claude account, an agent makes the draft.

## The vault

A vault is a folder with notes. It holds all data of Foki, so there is no second place. To see the notes in Obsidian, choose "Open folder as vault" there and then your folder. In a vault that Foki made, start with the note `HOME.md`.

- **Several vaults:** press the name of the vault at the top left to open another one or to create one. Settings, General, "Vaults" shows the list. "Take off the list" keeps all files.
- **One vault at a time:** agents and schedules work only for the open vault. You cannot change the vault while an agent works.
- **A moved folder:** if the folder is not there, Foki changes nothing and asks you to find it.
- **Page "Deals":** it shows only if a CRM is connected in this vault, for example HubSpot. Without one, your deals stay in the vault and the page is hidden. You rename or hide the page in Settings, "Company".
- **Deals:** a note with `type: deal` in its properties shows on the page "Deals". The note is the source. `meta/deals` in the database only adds what the note does not have.
- **You write nothing first.** After you connect a tool, an agent fills the vault from it. One time on each workday, it adds what is new. This works while the app is open, and each run uses your model.
- **The folder `foki/`:** the app writes notes about company, goals, numbers, deals, decisions, waiting, team and tools there. A deal that has its own note gets no second one. It updates them after each change and uses no model for this. Write your own notes below the line at the end of a note. This text stays.
- **`CLAUDE.md`:** the app fills the part between `foki:start` and `foki:end`. Write your own rules above or below it. Each agent reads this file.
- **Turn it off:** Settings, General, "This vault" has one switch for these notes and one for the agent. To start the agent at once, use "Fill the vault" in Settings, Runs.
- **Your own folders:** you can rename, add or delete folders. Then change the table in `CLAUDE.md`.
- **Tables:** the files in `views/` need Obsidian 1.9 or newer. You need no plugin.
- **Backup:** a private Git repository keeps all versions of the vault. See "Share a vault".

**A folder from an older version:** the app adds only the folder `foki/` to a folder with files. If your `CLAUDE.md` still has the first sentence of the starter vault, the app fills it. To get the new vault, copy the parts that you want from [`vault/`](../vault) into your folder. Keep your own `CLAUDE.md`, `autonomy.md` and `preferences.md`.


## Share a vault

You can use one vault with colleagues, or on two computers of your own. A private Git repository, for example on GitHub, holds the shared version. Each person has a full copy of the vault on their computer.

1. Install `git` (2.40 or newer) and the GitHub command line `gh`. Run `gh auth login` in a terminal. Foki uses this sign-in and stores no key.
2. Make an empty, private repository.
3. Open Settings, General, "Share this vault". Write `owner/name` and choose how you share.
4. Your colleague opens Foki and presses the name of the vault, "From a repository".

If your vault folder is a clone of a repository already, Foki finds it. You then only choose how you share.

| Way | What happens |
|---|---|
| Automatically | Foki shares each change some seconds after you or an agent stop writing. Changes of others come about each minute |
| By hand | You see the changed files, write a message and press "Share". Changes of others still come by themselves |

What Foki does when two people work at the same time:

- **Different fields of one task, or different places in one note:** both changes stay. You do nothing.
- **The same text:** the vault gets the version of the others. The sidebar shows "1 text with 2 versions". You see both and choose one. For a note, you can also keep both.
- **Two decisions on one card:** a finished card stays finished, and a "no" is stronger than a "yes". Foki shows you both.
- **Two new tasks with the same number:** both stay. One gets a new number, and the links to it change too.
- **One person deletes a task and the other one changes it:** the task stays.
- **Two people approve the same card or send the same message:** one computer does it. Without a connection to the repository, no agent starts on a card and no message goes out.
- **No connection:** you can work on. Your changes wait on your computer.

Foki stops and tells you why, if:

- another program started a merge and did not finish it. Press "Finish it": your later changes stay, and Foki shows you both versions of each text
- 25 files or more are missing and nobody said that this is right
- somebody replaced the history of the repository
- the repository is public

What stays on your computer: private cards and their files, numbers about single people, the page Governance, logs, `.env` files, key files, and each file with a text that looks like a key. The dialog lists these files with the reason.

Limits:

- All people with access to the repository can read all other parts of the vault, also older versions of a text. A card that you make private later stays in the older versions.
- A task has no owner yet. All people see the same list.
- A vault can be in iCloud Drive or Dropbox and in a repository at the same time, if the Git data is outside the drive. Foki offers "Move the Git data" for such a folder. It moves the content of `.git` to `~/.foki/git`, and the notes stay. After that, share this vault only from this computer. On another computer with the same drive, Foki shows that the Git data is not there and changes nothing. A colleague opens the vault from the repository, not from your drive.

## Shortcuts

Open Settings, General. Press the button of a shortcut and then press your keys. Escape goes back, Backspace turns the shortcut off, and "Reset" brings the default back.

| Action | Default |
|---|---|
| Quick entry, from each app | Control, Option, Space (Control, Alt, Space on Windows) |
| Search | Command K (Control K on Windows and Linux) |
| Write what you need | N |
| New task, on the page List | Space |
| New chat | C |
| Approve, reject | Arrow right, arrow left |
| Accept the card | Enter, also from the note. This key is fixed. Shift and Enter makes a new line |
| Card before, next card | Arrow up, arrow down |
| Later (next workday), who does it | L, G |
| Open a page | No default. You can set one for each page |

The quick entry needs two extra keys, because it works in each app. You can press the keys together or one after the other. The other shortcuts work only in Foki, so one key is enough.

## Files

| Path | Content |
|---|---|
| `<vault>/.foki/db` | The database: tasks, goals, numbers, deals. One document is one JSON file. |
| `<vault>/.foki/blobs` | The files that you added |
| `<vault>/.foki/settings.json` | Your name, the currency, the runs and the shortcuts of this vault |
| `<vault>/.foki/prompts` | The instructions of your own runs |
| `<vault>/.foki/sent.json`, `logs`, `state.json` | What was sent, and the history of the runs |
| `<vault>/foki` | Notes about your data, for you and for agents |
| `~/.foki/config.json` | The list of your vaults, your models and the settings of the app. They override `config.default.json`. |
| `~/.foki/secrets.json` | Keys of models, and the key for other apps |
| `~/.foki/vaults/<id>` | For one vault: its MCP servers, the sign-ins and what agents can use |
| `~/.foki/prompts` | Your copies of the instructions of the app |
| `~/.foki/before-version-2` | Your old files after the update from version 1. You can delete this folder when all is in the vault. |

Set `FOKI_HOME` to use another place than `~/.foki`.
