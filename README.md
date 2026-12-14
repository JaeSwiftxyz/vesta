# Venice Chat

Venice Chat is a free, open source chat app that uses your own Venice.ai credits.

## 3 ways to use it

1. **Download**. Get the Windows or Mac app from [GitHub Releases](https://github.com/TheBlockchainGods/venice-chat/releases/latest). No Node.js or terminal needed. See [Download and install](#download-and-install).
2. **Browser**. Open [venice.theblockchaingods.com](https://venice.theblockchaingods.com). Paste your key into the connection form. Use Settings to change or forget it.
3. **From the code**. Follow the [local quick start](#quick-start) to run the original version on your computer.

The download and browser links will work after their first publication.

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

No pressure to tip. Even $1 helps, but a free [GitHub star](https://github.com/TheBlockchainGods/venice-chat), a [follow](https://github.com/TheBlockchainGods), or sharing Venice Chat with a friend helps just as much.

Tips are optional. Open **Support** in the app to copy an address or display a QR code. Check that the coin and network match before sending a tip.

## Download and install

Choose the Windows x64 installer or the Mac disk image for Apple Silicon (aarch64) or Intel (x64). On Mac, check About This Mac if you are unsure. Use macOS 13 or later.

Check the file before opening it. Compare its SHA-256 checksum with the line for that file in `SHA256SUMS.txt` on the same release. You can use `Get-FileHash "filename.exe" -Algorithm SHA256` in Windows PowerShell or `shasum -a 256 "filename.dmg"` in Mac Terminal. Replace the sample filename with your download. If the values differ, stop and download it again.

- **Windows**. The installer has no verified publisher signature. If you trust the official file and SmartScreen appears, select **More info**, then **Run anyway**. Follow the installer and open Venice Chat from Start.
- **Mac**. Open the disk image and drag Venice Chat to Applications. Right-click the app and choose **Open**. If needed, use **System Settings > Privacy & Security > Open Anyway** after trying to launch it. The app uses an ad-hoc signature and has no Apple notarization.
- **If Mac says the app is damaged**, download it again and check the checksum. Only if you trust the verified official download, reinstall it in Applications and run `xattr -dr com.apple.quarantine "/Applications/Venice Chat.app"` in Terminal. This removes the download warning for that app. Do not bypass a malware warning or a failed checksum.

Open the app, paste your key and choose **Save key**.

## Security and privacy

GitHub builds and publishes official copies from the same [open code](https://github.com/TheBlockchainGods/venice-chat) you can read. Nobody uploads the finished app by hand. The only official addresses are [venice.theblockchaingods.com](https://venice.theblockchaingods.com) and [GitHub Releases](https://github.com/TheBlockchainGods/venice-chat/releases). Copies elsewhere are not ours.

Your API key stays on your device and goes directly to Venice with requests. We never see it, store it or pay for it. Venice charges your account and receives the conversation, instructions and images you send. Use an Inference Only key with a spending limit from [Venice API settings](https://venice.ai/settings/api).

- **Browser**. The key stays in this browser. Closing the tab normally clears it unless you choose **Remember on this device**. Restoring a tab can restore a session. **Forget key** clears the current tab's copy and the remembered copy. Close any other tabs with their own session keys.
- **Desktop**. The key stays in memory until you quit. Remember saves it in Windows Credential Manager or Mac Keychain. Forget key removes it.
- **Shared computers**. Leave Remember off. Someone using your browser profile may be able to use a saved key. Forget the key and clear private chats before leaving.
- **Chats, presets and estimated spending** stay in the browser or app on this device. They do not sync. Storage limits vary. Pictures can use several megabytes each. Clearing site or app data can erase your history. Use **Save chat** to keep a copy.

In the browser and desktop versions the page loads its own files. Only Venice receives API requests. Desktop makes these requests through the app. There are no trackers, ads, analytics or outside fonts. Links you open take you to other sites with their own rules.

### Check it yourself

1. Click the version in the footer of an official build to see the exact GitHub code. Local previews have no published version.
2. In the browser, press F12, open Network, then send a message. The only destination for requests should be `api.venice.ai`. Keep request details private because they include your key.
3. Open [GitHub Actions](https://github.com/TheBlockchainGods/venice-chat/actions) to see the build and publication steps. For downloads, compare the checksum as described above.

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

Go to [Venice API settings](https://venice.ai/settings/api), create an **Inference Only** key, and set a USD spending limit. Keep the key private. For the version run from code, restart the app after changing it.

### Privacy when running from code

Your key lives in the project folder's `.env` file on your PC. The local Node.js helper reads it and authenticates requests to Venice. The browser receives a flag indicating whether a key is configured. It does not need the key itself.

Both the web page and the helper listen only on `127.0.0.1`. When you send a message, the helper forwards the conversation context, active instructions, and any included images to the Venice API. The page also loads fonts from Google Fonts.

Chats are saved in browser local storage and backed up to `data/chats.local.json`. The helper stores presets in `data/presets.local.json` and the all-time cost estimate in `data/spend.local.json`. These files are plain text. Clearing browser storage alone can leave a backup on disk. Keep the project folder and your browser profile private.

## Build

Run `npm run build` to type-check the frontend and write production web files to `dist/`. The browser still needs the local helper for API requests. Use `npm run build:browser` for the browser site in `dist-browser/` or `npm run build:desktop` for the desktop interface in `dist-desktop/`. Use `npm run desktop:build` for the installer and `npm run desktop:dev` for a development window. Desktop builders need [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and Rust. The release workflow uses Rust 1.100.1. Users installing a release do not need these tools.

### Set up the official browser site

1. **Verify theblockchaingods.com first.** In the GitHub account or organization that owns this repository, open Settings > Pages > Add a domain. Enter `theblockchaingods.com`. Add GitHub's exact TXT name and value at the DNS provider. Click Verify and wait for Verified. Keep the TXT record.
2. Open repository Settings > Pages and choose **GitHub Actions** as the source.
3. Save `venice.theblockchaingods.com` under Custom domain.
4. At the DNS provider, add a **CNAME** with name `venice`, target `theblockchaingods.github.io`, TTL Auto or 3600 and DNS only. Leave the main site unchanged.
5. After approval, run **Publish Venice Chat to Pages** from main. The site uses the root path. The build copies `pages/CNAME` to the site root.
6. Wait for DNS and the certificate, enable **Enforce HTTPS**, then confirm HTTP redirects to HTTPS before entering a key.

The desktop release workflow also runs manually from main. Enter the version in the Tauri configuration without a leading v. Review the three installers and checksums before publishing the draft.

## Costs and errors

Venice charges for input and output tokens. Sending a question to another model makes another billable request. The app estimates costs from reported token counts and model prices. Missing usage or pricing can make the totals incomplete.

- **402** means you are out of balance. Check your Venice credits.
- **401 `PRO_ONLY_MODEL`** means the model needs Venice Pro. Choose another model.
- **429** means too many requests. Wait a few seconds and try again.

## FAQ

**Is it free?** The app is free. Venice bills API usage against your credits.

**Do I need Venice Pro?** Only some models require Pro. Choose one available to your account.

**Where is my key?** See [Security and privacy](#security-and-privacy) for each version.

**Does it send my chats anywhere?** Yes. Venice receives the context needed to generate each reply. Your saved chat history stays on your device.

**Can I use it on my phone?** Use the browser version. The version run from code listens on your PC's `127.0.0.1` address. A phone cannot connect to that address on your PC, even on the same Wi-Fi network.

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
