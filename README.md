# Venice Chat

Venice Chat is a free, open source chat app that runs on your own PC and uses your Venice.ai credits through the Venice API.

![A conversation in Venice Chat with reply costs and a model picker](docs/screenshots/chat.png)

| Compare answers | Set instructions | Support the project |
| --- | --- | --- |
| ![Search for another model](docs/screenshots/ask-another-model.png) | ![Select a saved preset for this chat](docs/screenshots/instructions.png) | ![View the optional tipping methods](docs/screenshots/support.png) |

Screenshots use sample conversations, prices, and balances.

## Why

Venice's free web plan has a daily prompt limit even if you bought credits. Those credits work through the Venice API, where you pay per token. Venice Chat lets you use them from a chat window on your own computer.

## Features

- Compare input and output prices in the model picker. Models marked `[uncensored]` are pinned first. Attach or paste up to four images with a `[vision]` model.
- Read replies as they stream in, or click **Stop**. Copy a whole Markdown reply or just one code block.
- Use **Ask another model** under the latest reply to search for a model and compare its answer to the same question.
- Track estimated costs for the last reply, this chat, and all time. Check your USD and DIEM balances when Venice provides them.
- Set **Instructions** for one chat and save presets to reuse. Open **Advanced** to adjust temperature and the maximum reply length in tokens.
- Search saved chats by title, instructions, or message text. Download a conversation as Markdown with **Save chat**.
- Open **Help** for a quick guide or use the info buttons for tips.

### Support this project

Tips are optional. Open **Support** in the app to copy an address or display a QR code. Check that the coin and network match before sending a tip.

## Quick start

Install [Node.js](https://nodejs.org/) 20 or newer and [Git](https://git-scm.com/). Choose the commands for your system and run them in a terminal.

### Windows PowerShell

```powershell
git clone https://github.com/TheBlockchainGods/venice-chat.git
cd venice-chat
npm install
Copy-Item .env.example .env
```

### macOS and Linux

```sh
git clone https://github.com/TheBlockchainGods/venice-chat.git
cd venice-chat
npm install
cp .env.example .env
```

### Start chatting

1. Open the new `.env` file in a text editor. Paste [your Venice key](#bring-your-own-venice-key) immediately after `VENICE_API_KEY=`, then save the file.
2. Run `npm run dev` in the project folder. Keep the terminal open while you chat.
3. Open [http://127.0.0.1:5173](http://127.0.0.1:5173) in your browser.

After setup on Windows, you can double-click [start-venice-chat.bat](start-venice-chat.bat) to start the app and open the default page. The web page uses port 5173 and the helper uses port 8787 by default. If you change the web port in `.env`, open the new address manually.

## Bring your own Venice key

Go to [Venice API settings](https://venice.ai/settings/api), create an **Inference Only** key, and set a USD spending limit. Keep the key private. Restart the app after changing it.

## Where your key is stored and privacy

Your key lives in the project folder's `.env` file on your PC. The local Node.js helper reads it and authenticates requests to Venice. The browser receives a flag indicating whether a key is configured. It does not need the key itself.

Both the web page and the helper listen only on `127.0.0.1`. When you send a message, the helper forwards the conversation context, active instructions, and any included images to the Venice API. The page also loads fonts from Google Fonts.

Chats are saved in browser local storage and backed up to `data/chats.local.json`. The helper stores presets in `data/presets.local.json` and the all-time cost estimate in `data/spend.local.json`. These files are plain text. Clearing browser storage alone can leave a backup on disk. Keep the project folder and your browser profile private.

## Build

Run `npm run build` to type-check the frontend and write production web files to `dist/`. The browser still needs the local helper for API requests. There is no hosted version. Everyone runs Venice Chat locally.

## Costs and errors

Venice charges for input and output tokens. Sending a question to another model makes another billable request. The app estimates costs from reported token counts and model prices. Missing usage or pricing can make the totals incomplete.

- **402** means you are out of balance. Check your Venice credits.
- **401 `PRO_ONLY_MODEL`** means the model needs Venice Pro. Choose another model.
- **429** means too many requests. Wait a few seconds and try again.

## FAQ

**Is it free?** The app is free. Venice bills API usage against your credits.

**Do I need Venice Pro?** Only some models require Pro. Choose one available to your account.

**Where is my key?** In `.env` on your PC. Never share that file.

**Does it send my chats anywhere?** Yes. Venice receives the context needed to generate each reply. Your saved chat history stays on your PC.

**Can I use it on my phone?** The app listens on your PC's `127.0.0.1` address. A phone cannot connect to that address on your PC, even on the same Wi-Fi network.

## Contributing

Read the [contributing guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## Security

Please [report vulnerabilities privately](SECURITY.md). Never post API keys or private chats in issues.

## Disclaimer

Venice Chat is unofficial. It is not affiliated with or endorsed by Venice.ai.

## Links

Made by Josh Walker AKA JUST G · [X: @TBG_JUST_G](https://x.com/TBG_JUST_G) · [LinkedIn](https://linkedin.com/in/joshua-walker-2166103bb) · [theblockchaingods.com](https://theblockchaingods.com) · [claudewar.info](https://claudewar.info)

## License

[MIT](LICENSE)
