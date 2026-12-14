# Vesta

A private, open source app for Venice AI

Use your Venice AI API credits in your browser, on your desktop or from code. See the estimated cost of every reply.

Vesta is an independent project and is not made by or affiliated with Venice.ai.

[Use it in your browser](https://vesta.theblockchaingods.com) | [Download the desktop app](https://github.com/TheBlockchainGods/vesta/releases/latest) | [Run it yourself](#run-it-yourself)

[X @TBG_JUST_G](https://x.com/TBG_JUST_G) | [LinkedIn](https://linkedin.com/in/joshua-walker-2166103bb) | [theblockchaingods.com](https://theblockchaingods.com)

<!-- TODO: Add the verified Telegram profile links for TheBlockchainGods, TBGgambles, TBGlounge and TBGcasino. Add Facebook and Instagram once the exact profile links are available. -->

## Why I built it

Venice's free web plan has a daily prompt limit even if you bought credits. Those credits work through the Venice API, where you pay per token. I built Vesta so you can use those credits from a chat window in your browser or a desktop app.

Vesta is an open source AI chat app with local chat history and estimated reply costs. If you want an uncensored AI client, the model picker puts Venice's uncensored models first.

- Compare model prices and use **Ask another model** to compare replies. Attach or paste up to 4 images with a vision model.
- Read replies as they come in, stop a reply, or copy Markdown and code.
- See estimated costs for the last reply, this chat and all time. Check your USD and DIEM balances when Venice provides them.
- Save **Instructions** as a preset. Set temperature and the reply limit in **Advanced**.
- Search saved chats by title, instructions or text. Use **Save chat** to download Markdown.
- Open **Help** or use the info buttons if you get stuck.

## Pick your version

### Browser

Use the Venice AI app from any computer or phone with a browser.

1. [Open Vesta](https://vesta.theblockchaingods.com).
2. Follow **Get started** to [make a Venice key](#get-a-venice-key). If you already have one, open **Settings**.
3. Paste the key, choose **Save key** and start chatting.

### Download and install

Use the Venice AI desktop app on Windows or Mac. You can install it without a terminal or Node.js.

1. Open [GitHub Releases](https://github.com/TheBlockchainGods/vesta/releases/latest). Choose Windows x64 or the Mac disk image for Apple Silicon (aarch64) or Intel (x64). On Mac, check **About This Mac** if you are unsure. Use macOS 13 or later.
2. Check the file against `SHA256SUMS.txt` on the release page. In Windows PowerShell, run `Get-FileHash "filename.exe" -Algorithm SHA256`. In Mac Terminal, run `shasum -a 256 "filename.dmg"`. Replace the sample filename with your download. If the value differs, download it again.
3. On Windows, run the installer and open Vesta from Start. On Mac, open the disk image and drag Vesta to Applications.
4. Open Vesta. Follow **Get started** to [make a Venice key](#get-a-venice-key), or open **Settings** and save the key you have.

**Windows**

The Windows installer isn't code signed yet, so Windows may show a blue 'Windows protected your PC' box. Click More info, then Run anyway. You can check the file against the checksums on the Releases page first.

**Mac**

The app uses an ad-hoc signature and has no Apple notarization. Right-click Vesta and choose **Open**. If needed, try **System Settings > Privacy & Security > Open Anyway** after trying to launch the app.

If Mac says the app is damaged, download it again and check the checksum. Only if you trust the verified official download, reinstall it in Applications and run `xattr -dr com.apple.quarantine "/Applications/Vesta.app"` in Terminal. This removes the download warning for that app. Stop if you see a malware warning or the checksum fails.

### Run it yourself

Use this version on your own computer if you want to run Vesta from code or change it.

1. Install [Node.js](https://nodejs.org/) 20 or newer and [Git](https://git-scm.com/).
2. Open a terminal and run these commands.

   ```sh
   git clone https://github.com/TheBlockchainGods/vesta.git
   cd vesta
   npm install
   ```

3. Copy the example with `Copy-Item .env.example .env` on Windows PowerShell, or `cp .env.example .env` on Mac or Linux.
4. [Make a Venice key](#get-a-venice-key). Open your new `.env` file in a text editor, paste the key after `VENICE_API_KEY=` and save.
5. Run `npm run dev`. Keep the terminal open and go to [http://127.0.0.1:5173](http://127.0.0.1:5173) in your browser.

After setup on Windows, you can double-click [start-vesta.bat](start-vesta.bat). The web page uses port 5173 and the helper uses port 8787 by default. If you change the web port, open the new address manually.

### Get a Venice key

1. Open [Venice API settings](https://venice.ai/settings/api). Sign in or [create a free account with my referral link](https://venice.ai/chat?ref=LY8mU5).
2. Click **Generate New API Key**, choose **Inference Only** and set a small spending limit.
3. Copy the key. Venice only shows it once.
4. In the browser or desktop app, open **Settings**, paste it and press **Save key**. For the version run from code, save it to `.env` and restart Vesta.

### Screenshots

| Desktop with controls open | Phone with controls hidden |
| --- | --- |
| <img src="docs/screenshots/chat.png" alt="Desktop Vesta chat with expanded model controls and sample reply costs" width="1440" height="900" loading="lazy"> | <img src="docs/screenshots/phone.png" alt="Vesta on a phone with model controls collapsed" width="360" height="800" loading="lazy"> |

| Compare models | Set instructions | Open Support |
| --- | --- | --- |
| <img src="docs/screenshots/ask-another-model.png" alt="The Vesta model comparison dialog" width="1440" height="900" loading="lazy"> | <img src="docs/screenshots/instructions.png" alt="The Vesta instructions dialog with a sample preset" width="1440" height="900" loading="lazy"> | <img src="docs/screenshots/support.png" alt="The optional tipping methods in Vesta Support" width="1440" height="900" loading="lazy"> |

Screenshots use sample conversations, prices and balances.

## Security and your API key

- **Browser.** Your key stays in that tab unless you choose **Remember on this device**. Vesta sends the key only to `api.venice.ai`. **Settings > Forget key** clears the current tab's copy and the remembered copy. Close other tabs using their own session keys. Restoring a tab can restore its session.
- **Desktop.** Your key stays in memory until you quit. **Remember on this device** saves it in Windows Credential Manager or Mac Keychain. **Settings > Forget key** removes both copies.
- **Run from code.** The web page and the helper listen on `127.0.0.1`. The helper reads the key from `.env` on your computer and forwards requests to Venice. To remove the key, clear its value from `.env` and restart Vesta. The browser does not receive the key.

Use **Remember on this device** only on a computer you trust. Venice charges your account and receives the messages, instructions and images you send. A private AI chat here means your saved chat history stays on your device. It does not sync.

The local helper backs up chats, presets and all-time cost estimates as plain text in the project folder. Clearing browser storage alone can leave a local backup. Save important conversations before clearing any site or app data.

All versions bundle their fonts. There are no trackers, ads or analytics. Links you open take you to other sites with their own rules.

[vesta.theblockchaingods.com](https://vesta.theblockchaingods.com) and [GitHub Releases](https://github.com/TheBlockchainGods/vesta/releases) are the only official places to get Vesta. GitHub builds the official copies from the same open code you can read.

To check a build, open the version in the footer or review [GitHub Actions](https://github.com/TheBlockchainGods/vesta/actions). In the browser version, you can use the Network tab to see API requests going to Venice. Keep request details private. They include your key. [Report vulnerabilities privately](SECURITY.md).

## Support

No pressure to tip. Even $1 helps, but a free [GitHub star](https://github.com/TheBlockchainGods/vesta), a [follow](https://github.com/TheBlockchainGods), or sharing Vesta with a friend helps just as much.

[Tip by card with Stripe](https://buy.stripe.com/3cIfZbf4pegd8KH54k4ZG03)

Crypto addresses are in Support inside the app. Check that the coin and network match before sending a tip. A free GitHub star helps too.

## FAQ

### Is it free?

The app is free. Venice bills API usage against your credits.

### Do I need Venice Pro?

Only some models require Pro. Choose one available to your account.

### Where is my key?

In your browser tab or its remembered storage, in desktop memory or your system credential store, or in the local .env file if you run from code.

### Does it send my chats anywhere?

Yes. Venice receives the context needed to generate each reply. Your saved chat history stays on your device.

### Can I use it on my phone?

No app store app, but the web version works in your phone's browser.

### Why did I get an error from Venice?

402 means you are out of balance. 401 with PRO_ONLY_MODEL means you need Pro for that model. 429 means you sent too many requests. Wait a few seconds and try again.

Venice charges for input and output tokens. Sending a question to another model makes another billable request. Estimates can be incomplete if usage or model prices are missing.

## More from me

- [claudewar.info](https://claudewar.info) maps global events, infrastructure activity and financial stress in one place.
- [theblockchaingods.com](https://theblockchaingods.com)
- [X @TBG_JUST_G](https://x.com/TBG_JUST_G)

<!-- TODO: New to AI? AI for Busy People (The Beginner's Guide to AI) is free at theblockchaingods.com -->

## Made by Josh Walker AKA JUST G

[X @TBG_JUST_G](https://x.com/TBG_JUST_G) | [LinkedIn](https://linkedin.com/in/joshua-walker-2166103bb) | [theblockchaingods.com](https://theblockchaingods.com)

## Build from source

- `npm run build` type-checks and builds the web files for the local helper in `dist/`.
- `npm run build:browser` builds the hosted browser app in `dist-browser/`.
- `npm run build:desktop` builds the desktop interface in `dist-desktop/`.
- `npm run desktop:build` packages the desktop app. Use `npm run desktop:dev` for a development window. Builders need the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). The desktop workflow uses Rust 1.100.1.

See the [maintainer guide](docs/MAINTAINERS.md) for the official browser site and desktop releases. Read the [contributing guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## License

[MIT](LICENSE)
