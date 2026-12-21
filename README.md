# Vesta

A private, open source app for Venice AI

Vesta is a free, open source AI chat app and Venice AI desktop app (formerly Venice Chat). Use your Venice API credits in your browser, on Windows or Mac, or from code. See the estimated cost of every reply.

Vesta is an independent project and is not made by or affiliated with Venice.ai.

Use it: [Use it in your browser](https://vesta.theblockchaingods.com) | [Download the desktop app](https://github.com/TheBlockchainGods/vesta/releases/latest) | [Run it yourself](#run-it-yourself)

Follow Josh: [X @TBG_JUST_G](https://x.com/TBG_JUST_G) | [LinkedIn](https://linkedin.com/in/joshua-walker-2166103bb) | [theblockchaingods.com](https://theblockchaingods.com) | [Telegram contact](https://t.me/gobalternate) | [Facebook](https://facebook.com/tbgjustg)

Live app: [vesta.theblockchaingods.com](https://vesta.theblockchaingods.com)

## What's new in v1.4.0

Updated December 20, 2026.

- In Video, make a starting frame from your prompt before you buy a video. Retry or discard it, then animate your video from the exact frame you keep.
- The frame price shows on the button before you generate. The video quote lists what you already spent on frames and the combined total for the clip.
- Enhance expands short ideas and polishes detailed scripts without removing details. If enhancement shortens or changes your prompt, Vesta keeps your original.
- When your price ceiling leaves out a model, Vesta says which one and what it picked instead, and can offer a shorter clip that fits.
- Video models that need an image no longer show up for text-only videos, so Auto and Manual only offer models that can make your clip.

Live now in the browser app at https://vesta.theblockchaingods.com and in the v1.4.0 Windows and Mac desktop release on GitHub Releases.

## What's new in v1.3.0

Updated December 19, 2026.

- Auto starts with Uncensored only on. Auto stays on Venice's uncensored and abliterated models unless you turn that off. Private only still limits Auto to the Private hosting tier.
- If Auto gets a content refusal, Vesta retries once on another suitable uncensored model and saves the combined estimated cost of both attempts on the reply.
- CSV and other documents are read on your device in a local worker. Each turn sends only the file text that fits the question, including matching rows from large tables.
- While you type, Vesta shows an estimated USD input cost for the prompt that will actually be sent. The price ceiling uses that same estimate.
- Each new assistant reply shows its estimated USD cost on the bubble. Older saved replies without a recorded cost stay unmarked.

## Video generation in v1.2.0

Open **Video** to describe a scene or attach a JPEG, PNG or WebP file up to 8 MB. Choose **Animate** for a starting frame or **Reference** for visual guidance. Auto checks compatible live Venice models and prices. Manual lets you compare quotes and choose the model and settings yourself. Audio support does not guarantee exact spoken dialogue.

**Prepare video** can spend separate text credits if Enhance prompt is enabled. Review or edit the result before generating. Vesta rechecks the live USD quote and your shared price ceiling immediately before submission. Venice does not lock the price. Each finished video is added to Estimated cost at the quote Vesta confirmed, and shows as Last video, Videos and All time. Prompt enhancement is not included. Check your Venice balance for actual charges.

You can keep chatting or stop and resume checking the same job. Stopping checks does not cancel a purchase. Keep the session open and download your MP4 before leaving or changing keys. Vesta limits previews to 256 MiB. Desktop saves to Downloads. Vesta asks Venice to clean up after validating the downloaded video. Video files and one-time links stay out of chat history.

Recent videos keeps up to 12 finished clips, and up to 150 MB, in IndexedDB on this device. The oldest clip is removed first when the list is full. Download any clip you want to keep. Clearing site or app data can erase Recent videos.

## File uploads and Enter key

In chat, attach up to four documents and four images, or drop them on the composer. Vesta reads PDF, text, code, CSV, JSON and Markdown files on your device. Extracted text goes to Venice with your messages in this chat until you reload. After that, attach the files again. Images still need a vision model.

Enter adds a new line. On desktop, Ctrl+Enter or Cmd+Enter sends. You can turn on Press Enter to send in Settings. On phones and tablets, Enter always adds a new line.

If Venice is receiving too many requests, Vesta shows that message and asks you to wait a few seconds and try again. Error 429 in the FAQ below covers the same case.

## What's new in v1.2.0

Updated December 19, 2026.

- Video studio. Describe a scene or attach an image, compare live quotes, and generate a clip.
- Estimated cost. Finished videos are added at the quote Vesta confirmed, and show as Last video, Videos and All time.
- Recent videos. Finished clips stay in IndexedDB on this device so you can preview or download them later.
- File uploads. Attach documents with your message. Vesta reads the files on your device and sends the extracted text to Venice.
- Enter key. Enter adds a new line. Desktop can send with Ctrl+Enter or Cmd+Enter, or you can turn on Enter to send in Settings.
- Rate limits. If Venice is receiving too many requests, wait a few seconds and try again.
- Auto v2 remains available, including smarter Auto, smart web search, citation badges, the thinking panel, styled tables and follow-up chips.

Live now in the browser app at https://vesta.theblockchaingods.com and in the v1.2.0 Windows and Mac desktop release on GitHub Releases.

## Why I built it

Venice's Free web plan limits how many prompts you can send each day. API credits are separate: you pay for each reply through the Venice API. A token is a small piece of text, and Venice bills by the token. I built Vesta, an independent Venice AI client, so you can use your Venice API credits in a simple chat window, in your browser or on your desktop.

Vesta saves your chats on your own device and shows an estimated cost for each reply. If you want uncensored AI chat, the model picker lists Venice's uncensored models first. It is a private AI chat in a practical sense: saved chats stay on your device and your key goes only to Venice. Venice still receives the messages you send. Open source means anyone can read the code.

- Compare model prices and use **Ask another model** to compare replies. Attach or paste up to 4 images with a vision model, and up to 4 documents such as PDF, text, code, CSV, JSON or Markdown.
- Read replies as they come in, stop a reply, or copy Markdown (a plain text file with simple formatting) and code.
- See estimated costs for the last reply, this chat and all time. Check your USD and DIEM (Venice's daily credit from staking) balances when Venice provides them.
- Save **Instructions** as a preset. Set temperature and the reply limit in **Advanced**.
- Search saved chats by title, instructions or text. Use **Save chat** to download a Markdown file.
- Open **Help** or use the info buttons if you get stuck.

## Who Vesta is for

- You bought Venice API credits and want a simple Venice API chat window for them.
- You use DIEM, Venice's daily credit from staking, and want your USD and DIEM balances shown while you chat.
- You want uncensored models, or chats that stay private on your own device.
- You want an open source AI chat app you can read, run yourself or change.
- You build with crypto or AI and want a readable MIT licensed codebase (TypeScript, React, Tauri and Express) to learn from or fork.

## Pick your version

Vesta has 3 versions. They all do the same chat. Pick one.

- Browser: nothing to install.
- Download and install: a Windows or Mac app.
- Run it yourself: from code.

### Browser

Use Vesta, an independent Venice AI app, in any browser on a computer or phone. There is nothing to install.

1. [Open Vesta](https://vesta.theblockchaingods.com).
2. Follow **Get started** to [make a Venice key](#get-a-venice-key). If you already have one, open **Settings**.
3. Paste the key, choose **Save key** and start chatting.

Your key stays in this browser. See [Security and your API key](#security-and-your-api-key) for how it is stored and how to remove it.

### Download and install

Install Vesta, a free Venice AI desktop app for Windows or Mac. You do not need a terminal or Node.js.

Only download Vesta from the official Releases page below. Copies from other sites are not ours.

1. Open [GitHub Releases](https://github.com/TheBlockchainGods/vesta/releases/latest).
2. Pick your file. Windows: the x64 setup file (`.exe`). Mac: the `.dmg` for your chip. Apple Silicon is `aarch64`. Intel is `x64`. If you are not sure, open the Apple menu, then **About This Mac**. Vesta needs macOS 13 or later.
3. Check the file. A checksum is a fingerprint that proves your download was not changed. Compare it with `SHA256SUMS.txt` on the release page. Windows PowerShell: `Get-FileHash "filename.exe" -Algorithm SHA256`. Mac Terminal: `shasum -a 256 "filename.dmg"`. Replace the sample filename with your download. If the values differ, download again.
4. Install. Windows: run the installer, then open Vesta from Start. Mac: open the disk image and drag Vesta to Applications.
5. Open Vesta. Follow **Get started** to [make a Venice key](#get-a-venice-key), or open **Settings** and save the key you have.

**Windows: SmartScreen warning**

The Windows installer is not code signed yet. Windows cannot confirm who published it, so SmartScreen may show a blue box that says "Windows protected your PC."

1. Check the checksum first (step 3).
2. Click **More info**.
3. Click **Run anyway**. Only do this if the file came from the official Releases page and the checksum matches.

**Mac: unsigned app warning**

The Mac app is not notarized by Apple. It has only an ad-hoc signature, which is a basic local signature without an Apple developer ID. macOS may block the first launch.

1. Right-click Vesta in Applications and choose **Open**.
2. Choose **Open** again in the box that appears.
3. If you do not see that option, try to open the app once, then go to **System Settings**, then **Privacy & Security**, and click **Open Anyway**.

If Mac says the app is damaged, download it again and check the checksum first. If you trust the verified official download, run `xattr -dr com.apple.quarantine "/Applications/Vesta.app"` in Terminal, which removes the download warning for that app. Stop if you see a malware warning or the checksum fails.

### Run it yourself

Use this version on your own computer if you want to run Vesta from code or change it. Node.js runs the app on your computer. Git downloads the code.

1. Install [Node.js](https://nodejs.org/) 20 or newer and [Git](https://git-scm.com/).
2. Open a terminal and run these commands.

   ```sh
   git clone https://github.com/TheBlockchainGods/vesta.git
   cd vesta
   npm install
   ```

3. Make your own settings file. This copies the sample file to a new file named `.env`. Run `Copy-Item .env.example .env` on Windows PowerShell, or `cp .env.example .env` on Mac or Linux.
4. [Make a Venice key](#get-a-venice-key). Open your new `.env` file in a text editor, paste the key after `VENICE_API_KEY=` and save. The `.env` file holds your key. Never share it or upload it. Git is set to ignore it.
5. Run `npm run dev`. Keep the terminal open and go to [http://127.0.0.1:5173](http://127.0.0.1:5173) in your browser. To stop Vesta, close the terminal window.

After setup on Windows, you can double-click [start-vesta.bat](start-vesta.bat). The web page uses port 5173 and the helper uses port 8787 by default. If you change the web port, open the new address manually.

### Get a Venice key

1. Open [Venice API settings](https://venice.ai/settings/api). Sign in or [create a free account with my referral link](https://venice.ai/chat?ref=LY8mU5).
2. Click **Generate New API Key**, choose **Inference Only** and set a small spending limit. A spending limit caps what the key can spend.
3. Copy the key. Venice only shows it once.
4. In the browser or desktop app, open **Settings**, paste it and press **Save key**. For the version run from code, save it to `.env` and restart Vesta.

### Screenshots

| Desktop with controls open | Phone with controls hidden |
| --- | --- |
| <img src="docs/screenshots/chat.png" alt="Vesta, a Venice AI desktop chat app, with model controls open and sample reply costs" width="1440" height="900" loading="lazy"> | <img src="docs/screenshots/phone.png" alt="Vesta on a phone with the model controls collapsed" width="360" height="800" loading="lazy"> |

| Compare models | Set instructions | Tips and Support |
| --- | --- | --- |
| <img src="docs/screenshots/ask-another-model.png" alt="Vesta model comparison dialog for comparing replies from two Venice AI models" width="1440" height="900" loading="lazy"> | <img src="docs/screenshots/instructions.png" alt="Vesta instructions dialog with a sample preset" width="1440" height="900" loading="lazy"> | <img src="docs/screenshots/support.png" alt="Vesta Support dialog with optional tip methods" width="1440" height="900" loading="lazy"> |

Screenshots use sample conversations, prices and balances.

## Security and your API key

Your API key works like a password for your Venice credits. Anyone who has it can spend them. This section says where Vesta keeps it, where it goes, and how to remove it.

### Where your key is stored

Browser:

- By default: in this tab only, and it is cleared when you close the tab. Restoring a closed tab can bring it back.
- With Remember on this device: in this browser's local storage for this site. It is not encrypted. Use this only on a computer you trust.

Desktop:

- By default: in memory until you quit.
- With Remember: in Windows Credential Manager or Mac Keychain.

Run from code:

- In the `.env` file on your computer. The helper reads it and sends requests to Venice. The browser page never receives the key.

### What leaves your device

- Your key, messages, instructions, images and chosen model go to Venice (`api.venice.ai`). Venice needs them to write each reply and bill you.
- Browser and desktop: they go straight from your device. Run from code: they go through the helper on `127.0.0.1`, which only your own computer can reach.
- Your key, messages, prompts, files and chats are never sent to me or to any other server. There are no ads, cookies, or personal tracking. Fonts are bundled.
- Vesta sends anonymous usage counts to `vesta.theblockchaingods.com` so I can see how many people use it and which features work. They never include anything you type or upload. See [Anonymous usage counts](#anonymous-usage-counts) below, including how to turn them off.
- The browser site also uses Cloudflare Web Analytics, a cookieless page counter, to count visits.
- GitHub hosts the browser version, so GitHub can see that a page was loaded, as with any website.
- Chats, presets and cost totals stay on your device. They do not sync.
- Links you open take you to other sites with their own rules. Vesta shows a warning first.

### Anonymous usage counts

Vesta counts how it is used, never who uses it or what they say. Each count is an event name with a few fixed labels, like "a reply finished, model X, Web Auto". The full list of events and the only values they can hold is in [`analytics/schema.js`](analytics/schema.js). The app, the local helper and the counter all drop anything not on that list.

What is counted:

- Opens, and whether this device has opened Vesta before today, this week or this month. This gives daily, weekly and monthly active totals.
- A check every 5 minutes while Vesta is open and visible, to show how many people are using it right now.
- One time steps: first visit, key saved, key worked, first reply or video, came back on a later day. Only yes or no is sent, never the key.
- Where you first came from, as one label such as reddit, google, direct or other. Only the site name is kept, never the full address.
- Chat replies and videos: finished, stopped or failed, which public Venice model was used, and which features were on, such as Auto, Web or Deep.
- File types you attach, such as CSV, PDF or image, and how many. Never names or contents.
- Settings you switch on or off, links to Venice, GitHub or tips that you open, and saved chat exports.
- Errors as a status number and a short kind, such as 402 low balance. Never the error text.
- The app version, Browser, Desktop or Local, and your type of operating system.

What is never sent: your key, messages, prompts, instructions, replies, file names or contents, chat titles, balances, costs, IP address, user ID, device ID or anything else that could identify you. Vesta keeps a small note on your device, stored as `vesta-analytics-v1`, so it can tell a returning device from a new one without any ID. That note never leaves your device. Only the yes or no answers above do.

Counts are stored in Cloudflare Workers Analytics Engine for three months. Only I can see them, behind a Cloudflare Access login. The counter has logging turned off and does not record IP addresses.

How to turn them off:

- Browser and desktop: open **Settings** and uncheck **Share anonymous usage counts**.
- Browsers with Global Privacy Control or Do Not Track turned on send nothing.
- Run from code: set `VESTA_ANALYTICS=off` in `.env` and restart.
- Desktop builds you compile on your own computer send nothing.

### How to remove your key

- Browser and desktop: open **Settings**, then click **Forget key**. It clears the tab copy and the remembered copy.
- Run from code: delete the value after `VENICE_API_KEY=` in `.env`, save, and restart Vesta.
- If you think someone saw your key, delete it in [Venice API settings](https://venice.ai/settings/api) and make a new one.

### Your saved chats

Run it yourself also keeps a plain text backup of chats, presets and all-time cost estimates in the project folder. Clearing browser storage alone can leave that backup. Save important chats before you clear site or app data. Your saved chat history stays only on your device.

### Official downloads and checking a build

Only [vesta.theblockchaingods.com](https://vesta.theblockchaingods.com) and [GitHub Releases](https://github.com/TheBlockchainGods/vesta/releases) are official. GitHub builds the official copies from the same open code you can read.

1. Click the version in the app footer to see the exact code.
2. Review [GitHub Actions](https://github.com/TheBlockchainGods/vesta/actions).
3. In the browser version, press F12, open Network and send a message. Chat requests go only to `api.venice.ai`. The only other requests are Cloudflare's cookieless visit count and the anonymous usage counts sent to `/api/e` on the same site. Open one to see exactly what it holds. Keep Venice request details private because they include your key.

[Report vulnerabilities privately](SECURITY.md).

## Support

No pressure to tip. Even $1 helps, but a free [GitHub star](https://github.com/TheBlockchainGods/vesta), a [follow](https://github.com/TheBlockchainGods), or sharing Vesta with a friend helps just as much.

[Tip by card with Stripe](https://buy.stripe.com/3cIfZbf4pegd8KH54k4ZG03)

Crypto addresses are in Support inside the app. Check that the coin and network match before you send a tip.

## Auto and chat controls

New chats start in Auto. Use the model button below the message to pick a model or filter by privacy, vision and uncensored options. Auto uses the Venice model list and local rules to weigh task fit, context, privacy and estimated cost. It favors Private models on ties. Anonymized models can use outside providers. Uncensored only starts on and limits Auto to Venice's uncensored and abliterated models. Private only in Advanced limits Auto to Venice's Private tier, which may include partner servers. A manual choice is separate.

Web Auto lets Venice decide when to search. Web On requests a search. Both allow Venice to read links in your message. Web Off disables search and link reading. The price ceiling allows about $0.01 for a possible search. Reply estimates include confirmed search fees. Unconfirmed fees may change your total.

Deep favors reasoning and asks for extra effort when available. Expand the thinking panel to see details supplied by the model during this session. Copy and saved chat exports contain the answer without those details. Auto may try up to two other eligible models if your plan excludes its first choice.

## FAQ

### Is it free?

Yes. Vesta is free. Venice charges the credits in your own Venice account for each reply.

### Do I need Venice Pro?

Only some models need Venice Pro. If a model gives an error, pick another model or check your Venice account.

### Where is my key?

In your browser tab or its remembered storage, in desktop memory or your system credential store, or in the `.env` file on your computer if you run from code. You can remove it any time with Forget key in Settings, or by clearing the `.env` value.

### How do I remove my key?

Browser and desktop: open Settings, then click Forget key. Run from code: clear the `.env` value and restart Vesta.

### Does it send my chats anywhere?

Vesta sends the conversation to Venice for each reply. Anonymized models can use other providers. Web search and link reading can involve outside services. Use Private only in Auto and set Web to Off to limit sharing. Vesta saves chat history on your device and never sends your chats to me.

### Does Vesta track me?

Not you personally. Vesta sends anonymous usage counts, like how many people opened it today and which models replied, so I can improve it. They never include your key, messages, files or anything that identifies you, and there is no user ID. Turn them off in Settings, or with VESTA_ANALYTICS=off in .env when you run from code.

### Can I use it on my phone?

There is no app store app. The browser version works in your phone's browser.

### Is Vesta made by Venice?

No. Vesta is an independent project and is not made by or affiliated with Venice.ai.

### Is there a desktop app for Venice AI?

Yes. Vesta is a free desktop app for Venice AI, on Windows and Mac. Download it from the Releases page on GitHub. It is an independent project and is not made by Venice.

### How do I use my Venice API credits in a chat app?

Make a Venice API key, then open Vesta in your browser, install the desktop app, or run it from code. Paste the key in Settings. Vesta sends your messages to Venice and shows the estimated cost of each reply.

### Does Vesta show my DIEM balance?

Yes, when Venice reports it. Vesta shows your USD and DIEM balances next to your estimated reply costs. DIEM is Venice's daily credit from staking. Vesta has no wallet connection and does not stake, buy or sell anything.

### Can I use uncensored models?

Vesta lists Venice's uncensored models first in the model picker, for uncensored AI chat. Which models you can use depends on your Venice account. Vesta does not change what a model allows.

### Is Vesta an alternative to the Venice web app?

It is a separate chat window for the Venice API. It uses your own API key and credits. It does not replace your Venice account, and its features differ from Venice's own app.

### Why did I get an error from Venice?

Venice sends a number with each error. Error 402 means your Venice balance is too low, so add credits in your Venice account. Error 401 means Venice declined the request, so check your key in Settings and check that your account can use that model. Some models need Venice Pro. Error 429 means too many requests too fast, so wait a few seconds and try again.

### Are the costs exact?

No. Vesta shows estimates from Venice's listed prices. Venice charges for the input and output tokens. Asking another model sends a second request that is billed too. Estimates can be incomplete if usage or model prices are missing. Your real charges are in your Venice account.

## Made by Josh Walker AKA JUST G

[X @TBG_JUST_G](https://x.com/TBG_JUST_G) | [LinkedIn](https://linkedin.com/in/joshua-walker-2166103bb) | [theblockchaingods.com](https://theblockchaingods.com) | [Telegram contact](https://t.me/gobalternate) | [Facebook](https://facebook.com/tbgjustg)

## More from me

- [claudewar.info](https://claudewar.info) is a live globe that shows when global events, infrastructure activity and financial stress line up, with layers like military flights, ships, markets, GPS jamming and space weather. AI helps explain what it all means. Preview it free, or make a free account for 51 layers.
- [theblockchaingods.com](https://theblockchaingods.com) is home to The Blockchain Gods.

## Build from source

- `npm run build` type-checks and builds the web files for the local helper in `dist/`.
- `npm run build:browser` builds the hosted browser app in `dist-browser/`.
- `npm run build:desktop` builds the desktop interface in `dist-desktop/`.
- `npm run desktop:build` packages the desktop app. Use `npm run desktop:dev` for a development window.
- Builders need the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). The official desktop build uses Rust 1.100.1 (Rust is the language Tauri apps are built with). It is set in `.github/workflows/desktop-release.yml`.

See the [maintainer guide](docs/MAINTAINERS.md) for the official browser site and desktop releases. Read the [contributing guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## License

[MIT](LICENSE)
