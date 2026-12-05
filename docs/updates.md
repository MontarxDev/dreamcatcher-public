# Publishing an update feed

DreamCatcher stays a private repository. The update checker does not download or
install anything. It reads one address, `RELEASES_URL` in `src-tauri/src/updates.rs`.

That address may be either:

- the GitHub releases API (`https://api.github.com/repos/<owner>/<repo>/releases`), or
- a single public JSON file.

A private GitHub API answers 404 to an anonymous check. The app then says
"Couldn't check for updates" and the reason. It never says "You're up to date"
when the feed could not be read.

## Public JSON manifest

Host a file somewhere that is already public (a static file host you control,
for example). Do not make this repository public to publish the file.

```json
{
  "version": "0.3.0",
  "url": "https://downloads.example.com/DreamCatcher_0.3.0_amd64.AppImage",
  "sha256": "64 lowercase or uppercase hex characters of the AppImage",
  "notes": "One short sentence about the build."
}
```

- `version` is `X.Y.Z` or `vX.Y.Z`. Tags that start with `test-` are ignored.
- `url` is an `https://` link to the build. The checker shows it; it does not fetch the file.
- `sha256` is the SHA-256 of that file, 64 hex digits.
- `notes` is plain text. It is shown with the "Version X is available" line.

`RELEASES_URL` is `https://github.com/MontarxDev/DreamCatcher-releases/releases/latest/download/latest.json`.
Tag pages for a GitHub release list use `https://github.com/MontarxDev/DreamCatcher-releases/releases/tag/`.
