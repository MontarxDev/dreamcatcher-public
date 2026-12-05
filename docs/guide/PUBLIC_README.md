# DreamCatcher

## Dedication

Dedicated to my father, David Davis.  
The man of a thousand stories and endless dreams.

A writing app for Linux. Chapters, the Story Bible, and backups stay on your computer. Optional help with prose uses a local [Ollama](https://ollama.com) model. You do not need an account.

![A chapter open in the editor](img/editor.png)

## Download

The latest Linux build is on the [releases page](https://github.com/MontarxDev/DreamCatcher-releases/releases/latest).

| File | Use it when |
| --- | --- |
| `DreamCatcher_*_amd64.AppImage` | You want one file you can run without installing |
| `DreamCatcher_*_amd64.deb` | You want a menu entry on Linux Mint or Ubuntu |

Both are 64-bit. DreamCatcher does not ship macOS or Windows builds.

## Install

### AppImage

```bash
chmod +x DreamCatcher_*_amd64.AppImage
./DreamCatcher_*_amd64.AppImage
```

If it does not start, install FUSE and try again:

```bash
sudo apt update
sudo apt install libfuse2t64
```

On older Ubuntu releases the package is `libfuse2`.

### .deb (Linux Mint / Ubuntu)

```bash
sudo apt install ./DreamCatcher_*_amd64.deb
```

Open **DreamCatcher** from the application menu. Your projects live in `~/.local/share/DreamCatcher/` and stay there if you remove the package.

## Verify your download

Downloads are signed with minisign. The public key is `RWTTrK4Sb8jW9O8sAYqUL8TRqlE3W41qXqdESN9Kmh3xl78Pk43GvPk5`.

In the folder that contains the download, its `.minisig` signature, and `SHA256SUMS`:

```bash
minisign -Vm <file> -P RWTTrK4Sb8jW9O8sAYqUL8TRqlE3W41qXqdESN9Kmh3xl78Pk43GvPk5
sha256sum -c SHA256SUMS
```

`minisign -Vm <file> -P <key>` checks that the signature was made with that key. `sha256sum -c SHA256SUMS` checks that the file bytes match the published checksums.

## First hour

1. **New** on the home screen. Name the project. The editor opens on the first chapter.
2. Add chapters from **New** in the left sidebar, or **Ctrl+Shift+N**.
3. Open **Story Bible** for characters, places, and plot (**Ctrl+B**).
4. For local prose help, install Ollama from **Settings → AI & Models**, then pull a model. To use Gemma 4 12B:

   ```bash
   ollama pull gemma4:12b
   ```

   Set **Default Ollama model** to `gemma4:12b`. In the Story Bible, open **Match My Style**, add a sample of your prose, and turn the profile on. In **Write**, turn on **Use my style**. Suggestions wait in History until you apply them.

5. Export chapters from **Ctrl+K** as `.docx`, `.pdf`, `.md`, `.txt`, or `.epub`. API keys are never included.
6. **Settings → Backups** writes a `.zip` (`DreamCatcher-backup-<date>.zip`) and restores it, including older `.dcbackup` files.

![Projects on the home screen](img/home.png)

Spell-check follows **Settings → Appearance → Manuscript language** (English, French, Spanish, or German). A red wavy line marks a misspelling. Right-click for suggestions.

A scanned PDF needs the Tesseract program (`sudo apt install tesseract-ocr`). English, French, Spanish, and German language data download once on first use if they are not already installed.

![Manuscript language, including French, Spanish, and German](img/language.png)

## Privacy

Writing, the Story Bible, spell-check, and backups run locally. In the default Local mode, your manuscript is not sent to a service.

Internet calls in the app, and only in these cases:

- **Update check**, off until you use Settings → App → Check for updates (or turn on Check weekly): `GET https://github.com/MontarxDev/DreamCatcher-releases/releases/latest/download/latest.json`. Nothing is downloaded or installed. If the feed cannot be read, the app says so.
- **Ollama on this computer:** `http://127.0.0.1:11434` (`/api/tags`, `/api/chat`, `/api/pull`).
- **Ollama install**, if you click Install: the official Linux tarball from `https://ollama.com/download/ollama-linux-amd64.tar.zst` (or arm64) and the checksum at `https://github.com/ollama/ollama/releases/latest/download/sha256sum.txt`.
- **Models you choose to download:** Whisper from `https://huggingface.co/Xenova/whisper-tiny.en`, `whisper-base.en`, or `whisper-small.en`; optional Vosk from `https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip` and `https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-linux-x86_64-0.3.45.zip`.
- **Scanned-PDF language data**, the first time it is missing: `https://github.com/tesseract-ocr/tessdata_fast/raw/4.1.0/` plus `eng.traineddata`, `fra.traineddata`, `spa.traineddata`, or `deu.traineddata`.
- **Cloud providers**, only after you save a key and select that provider: `api.x.ai`, `api.openai.com`, `api.anthropic.com`, `generativelanguage.googleapis.com`, or a custom base URL you enter. Picture URLs returned by an image provider are fetched once and stored locally.

Keys stay in the system keyring (or a private `secrets.json` if the keyring is unavailable). They are not part of exports or backups.

A longer walkthrough, including troubleshooting, is in the app source under `docs/guide/README.md`.

## Spell-check dictionaries

The offline word lists are Hunspell data bundled with the app: English (`dictionary-en`, MIT AND BSD), French (`dictionary-fr`, MPL-2.0), Spanish (`dictionary-es`, GPL-3.0 OR LGPL-3.0 OR MPL-1.1), and German (`dictionary-de` / igerman98, GPL-2.0 OR GPL-3.0).
