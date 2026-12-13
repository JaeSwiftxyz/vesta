# Venice Chat: use your Venice.ai credits without the daily limit

Venice's free web plan caps you at a daily prompt limit even if you bought credits. Credits do work through the Venice API, so this app is a simple local chat UI that runs on your own PC and spends your credits through the API, pay per use.

## Features

- Model picker for the text models on your Venice account. Models that accept images are marked.
- Streaming replies, with a Stop button.
- Estimated cost badge for the current chat, from token counts and the model's prices.
- Optional system prompt for each chat.
- Saved chats: new, rename, and delete. The first message becomes the title.
- Image attach or paste (up to 4) when the selected model supports it.
- Markdown replies, with copy on code blocks.

## Setup

You need Node.js 20 or newer.

Mac and Linux:

```bash
git clone https://github.com/TheBlockchainGods/venice-chat.git
cd venice-chat
npm install
cp .env.example .env
```

Windows PowerShell:

```powershell
git clone https://github.com/TheBlockchainGods/venice-chat.git
cd venice-chat
npm install
Copy-Item .env.example .env
```

Create an **Inference Only** key at [venice.ai/settings/api](https://venice.ai/settings/api) and set a USD spending limit on it. Open the `.env` file in the project folder and paste the key after the equals sign:

```
VENICE_API_KEY=your-key-here
```

Start the app:

```bash
npm run dev
```

Open http://127.0.0.1:5173

On Windows you can double-click `start-venice-chat.bat` instead. It starts the app and opens http://127.0.0.1:5173.

The chat page uses port 5173 and the local API uses port 8787. To change either one, uncomment the optional port lines in the `.env` file in the project folder. The page stays on 127.0.0.1. The Windows shortcut always opens port 5173, so if you change the page port, open the new address yourself.

## Privacy

The app runs only on 127.0.0.1. Your API key stays on your machine and never goes to the browser. Chats are saved locally, in the browser and in a file on your PC.

## Costs

You pay Venice per token. Set a USD spending limit on your key.

- **402** means you are out of balance.
- **401** `PRO_ONLY_MODEL` means that model needs Venice Pro. Pick another model.

## Disclaimer

Unofficial. Not affiliated with or endorsed by Venice.ai. Use under Venice's terms.

Built by JUST G, [theblockchaingods.com](https://theblockchaingods.com), X [@TBG_JUST_G](https://x.com/TBG_JUST_G)
