# DreamCatcher user guide

## Dedication

Dedicated to my father, David Davis.  
The man of a thousand stories and endless dreams.

DreamCatcher is a writing app for Linux. Your chapters, Story Bible, and backups stay on this computer. Local writing tools use [Ollama](https://ollama.com) when you want help with prose. You do not need an account.

This guide covers Linux Mint and Ubuntu.

![Projects on the home screen](img/home.png)

## Install

Download the latest build from [DreamCatcher releases](https://github.com/MontarxDev/DreamCatcher-releases/releases/latest). You want one of these files:

- `DreamCatcher_<version>_amd64.AppImage` — one file you can run without installing
- `DreamCatcher_<version>_amd64.deb` — installs a menu entry on Mint and Ubuntu

Check the file before you open it. Downloads are signed with minisign. The public key is `RWTTrK4Sb8jW9O8sAYqUL8TRqlE3W41qXqdESN9Kmh3xl78Pk43GvPk5`.

```bash
minisign -Vm <file> -P RWTTrK4Sb8jW9O8sAYqUL8TRqlE3W41qXqdESN9Kmh3xl78Pk43GvPk5
sha256sum -c SHA256SUMS
```

The same steps are written out in [Verify your download](PUBLIC_README.md#verify-your-download).

### AppImage

```bash
chmod +x DreamCatcher_*_amd64.AppImage
./DreamCatcher_*_amd64.AppImage
```

If the file does not start, install the desktop integration library and try again:

```bash
sudo apt update
sudo apt install libfuse2t64
```

On older Ubuntu releases the package name is `libfuse2`.

### .deb on Linux Mint or Ubuntu

```bash
sudo apt install ./DreamCatcher_*_amd64.deb
```

Then open **DreamCatcher** from the application menu. The package name is `dreamcatcher-app`.

Your projects are stored in `~/.local/share/DreamCatcher/`. Removing the package does not delete that folder.

## First steps

### Create a project

On the home screen, choose **New**. Name the project. You can also name the first chapter and set a genre. The genre is saved on the Story Bible overview. **Create** opens the editor.

![New project dialog](img/new-project.png)

![A chapter open in the editor](img/editor.png)

### Chapters

The left sidebar is the chapter list.

- **New** adds a chapter titled Untitled. Click the title to rename it.
- **Ctrl+Shift+N** does the same.
- Drag chapters to reorder them.
- Deleting a chapter moves it to the Recycling Bin. Open the bin from the command palette (**Ctrl+K**, type “Recycling”) and restore it from there. **Empty bin** is the only way to remove those items for good, and it asks you to confirm.

### Story Bible

**Story Bible** in the left sidebar (or **Ctrl+B**) is the place for characters, places, plot, and the notes a tool may use later. Nothing in the Bible is applied to a chapter until you accept it.

![Story Bible](img/story-bible.png)

### Match My Style with Ollama (`gemma4:12b`)

Match My Style measures samples of your prose on this computer and keeps one profile for the project. A local model then uses that profile when you turn **Use my style** on.

1. Install Ollama from **Settings → AI & Models**. The panel shows what will be installed. The password dialog is the system one (PolicyKit). DreamCatcher never sees the password.
2. Pull the model. `gemma4:12b` is not in the short recommended list, so pull it yourself and then type the name:

   ```bash
   ollama pull gemma4:12b
   ```

3. In **Settings → AI & Models**, leave the mode on **Local**. Set **Default Ollama model** to `gemma4:12b`. The address stays `http://127.0.0.1:11434`.
4. Open **Story Bible → Match My Style**. Add one to five samples (paste, or pick a chapter). Turn the profile on.
5. Open **Write** (right-hand tools, or **Ctrl+K**). Turn on **Use my style**. A suggestion lands in History for you to read before it touches the chapter.

The style measurement itself does not use the network. The model call stays on your machine when the provider is Local.

### Export

**Ctrl+K**, then:

| Command | File |
| --- | --- |
| Export chapters as .docx | Manuscript with chapter headings |
| Export chapters as .pdf | Same, with a basic font (unusual characters are simplified) |
| Export chapters as .md | Markdown |
| Export chapters as .txt | Plain text |
| Export chapters as .epub | EPUB |

The same actions are under **Settings → Data**.

### Backups and restore

**Settings → Backups** keeps automatic copies as `.zip` files named `DreamCatcher-backup-<date>.zip`. A copy includes the project, the Story Bible, and pictures stored with the project. You choose how often, how many recent copies to keep, and how many daily copies to keep. **Back up now** (on that screen or under **Settings → Data**) writes one immediately. **Open backups folder** shows where they are. An optional extra folder can be a USB drive or any directory you pick.

![Backups](img/backups.png)

**Import backup file** on that same screen reads a new `.zip` backup or an older `.dcbackup` file and creates a project from it. Import does not delete the project you already have open.

### Spell-check

**Settings → Appearance → Manuscript language** is English, French, Spanish, or German. Misspellings in the chapter you are typing get a red wavy underline. Right-click the word for up to five suggestions, **Add to dictionary**, or ignore.

![Manuscript language](img/language.png)

The word list for that language loads the first time you write in it. It is already in the app. No download. Names you add are saved with your settings on this computer (up to 2000 words). Italian and other languages are not underlined.

A cleanup pass that fixes a short list of English typos still uses the English list. It does not rewrite French, Spanish, or German for you.

### Scanned PDF import

**Import** on the home screen accepts `.txt`, `.md`, `.docx`, `.pdf`, `.rtf`, and `.odt`. A PDF that already has real text is read directly. A scan (almost no text layer) needs the Tesseract program:

```bash
sudo apt install tesseract-ocr
```

DreamCatcher then reads the scan in the manuscript language:

| Manuscript language | Tesseract data |
| --- | --- |
| English | `eng` |
| French | `fra` |
| Spanish | `spa` |
| German | `deu` |

If that language file is not on the computer yet, DreamCatcher downloads it once into `~/.local/share/DreamCatcher/tessdata/` from the public `tessdata_fast` files (`eng.traineddata`, `fra.traineddata`, `spa.traineddata`, `deu.traineddata`). It does not install anything into the system. Other languages stop with a message instead of guessing.

The import screen shows which page it is reading. **Cancel** stops before the next page.

## Privacy

Chapters, the Story Bible, spell-check, and backups run on this computer. With the default **Local** AI mode, a writing session does not send your manuscript anywhere.

The app can use the network. These are the calls in the current code, and when they happen:

**Update check (optional, off by default).** Settings → App → **Check for updates**, or the **Check weekly** switch. One request:

- `GET https://github.com/MontarxDev/DreamCatcher-releases/releases/latest/download/latest.json`

The check does not download or install a new build. If the feed cannot be read, the app says so. It does not pretend you are up to date.

**Ollama on this machine (not the public internet).** Health, chat, and model pull, only while you use local AI:

- `GET http://127.0.0.1:11434/api/tags`
- `POST http://127.0.0.1:11434/api/chat`
- `POST http://127.0.0.1:11434/api/pull`

The address must stay on localhost. A non-local address is refused.

**Ollama install, only if you click Install:**

- `GET https://ollama.com/download/ollama-linux-amd64.tar.zst` (or the arm64 tarball on that machine)
- `GET https://github.com/ollama/ollama/releases/latest/download/sha256sum.txt` (the checksum is verified before install)
- **Open ollama.com** opens `https://ollama.com/download` in the browser

**Model and language-data downloads, only when you start them:**

- Whisper dictation models, from Settings → Voice: `GET https://huggingface.co/Xenova/whisper-tiny.en/resolve/main/<file>`, and the same path for `Xenova/whisper-base.en` and `Xenova/whisper-small.en`
- Optional Vosk English model: `GET https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip`
- Optional Vosk library: `GET https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-linux-x86_64-0.3.45.zip`
- Scanned-PDF language data, the first time that file is missing: `GET https://github.com/tesseract-ocr/tessdata_fast/raw/4.1.0/eng.traineddata` (and `fra.traineddata`, `spa.traineddata`, `deu.traineddata` for the other manuscript languages)

**Cloud AI, only if you save a key and choose that provider.** The text of that request is sent to the provider. Image prompts go to the image endpoint. If the provider answers with a picture URL, DreamCatcher fetches that URL once and stores the picture locally.

- Grok / xAI chat: `https://api.x.ai/v1/chat/completions`
- Grok / xAI images: `https://api.x.ai/v1/images/generations`
- OpenAI chat and model list: `https://api.openai.com/v1/chat/completions`, `https://api.openai.com/v1/models`
- OpenAI images: `https://api.openai.com/v1/images/generations`
- Anthropic: `https://api.anthropic.com/v1/messages`, `https://api.anthropic.com/v1/models`
- Gemini: `https://generativelanguage.googleapis.com/v1beta/…`
- A custom OpenAI-compatible base URL you type yourself

Keys are kept in the system keyring. If the keyring is unavailable they fall back to a private file (`secrets.json`, mode 0600) in the app data folder. Keys are not written into SQLite, exports, or backups.

So the short version is accurate for a normal local setup: the only internet calls are the optional update check and downloads you start (Ollama’s installer, writing or voice models, Tesseract language data). Cloud providers are a separate choice, and they are off until you add a key.

## Troubleshooting

**The AppImage does nothing.** Run it from a terminal so you can see the error. Install `libfuse2t64` (or `libfuse2`). Make sure the file is executable (`chmod +x`).

**The window opens off the screen after you unplug a monitor.** DreamCatcher puts the window back on a monitor that is still attached. If a session was left maximized on a display that is gone, choose **Settings** is not required: quit and open the app again. The saved position is in `~/.config/com.dreamcatcher.desktop/.window-state.json`. Moving that file aside and starting again uses the default size.

**Spell-check never underlines.** Set **Settings → Appearance → Manuscript language** to English, French, Spanish, or German. The underline appears on the paragraph you are editing, after a short pause. Words you added, and words with digits, are skipped. Right-click the word if you want suggestions.

**A scanned PDF says OCR is not available.** Install `tesseract-ocr`. If the message says the language data could not be downloaded, connect once and import again. The file is saved under `~/.local/share/DreamCatcher/tessdata/` and later imports of that language stay offline.

**A PDF imports as one block of garbage.** It probably has a text layer that is not a real scan. Export a `.txt` or `.docx` from the original program and import that.

**Ollama says it is offline.** In **Settings → AI & Models**, use **Recheck** or **Start Ollama**. The log is `~/.local/share/DreamCatcher/logs/ollama-setup.log`. Models live in `~/.ollama/`.

**`gemma4:12b` is not in the list.** Pull it in a terminal (`ollama pull gemma4:12b`), then type that exact name into **Default Ollama model** and choose **Auto-detect local models**.

**A cloud tool says the key is missing.** Local mode does not use a cloud key. If you switched that tool to a cloud provider, add the key in **Settings → AI & Models**. The status “key ready” means the key is stored. It does not mean the provider is reachable.

**I deleted a chapter.** Open the Recycling Bin and restore it. Empty bin cannot be undone.

**Where is my work?** `~/.local/share/DreamCatcher/`. Take a backup from **Settings → Backups** before you copy or replace that folder.
