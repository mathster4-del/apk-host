# Garvit Gupta APK Hub

A clean, modern, static website for hosting and distributing Android APKs with **zero-coding automatic updates** via GitHub Actions.

**All apps and this website are made by Garvit Gupta.**

## Folder Structure

```text
.
├── .github/
│   └── workflows/
│       └── update-apks.yml      # Auto-updates apps.json & build/ on push
├── apks/
│   └── .gitkeep                 # Drop your .apk files here
├── build/
│   └── .gitkeep                 # Auto-synced static publish directory
├── scripts/
│   └── generate_manifest.py     # Scans apks/, extracts metadata, syncs build/
├── apps.json                    # Generated app catalog manifest
├── index.html                   # Static website markup
├── style.css                    # Dark-mode-first glassmorphic CSS3
├── script.js                    # Pure Vanilla JS (search, sort, download)
└── README.md
```

## How to Add or Remove an APK (No Coding Required)

1. Open your repository on GitHub.
2. Navigate to the **`apks/`** folder.
3. Click **Add file → Upload files**, then **drag and drop** your `.apk` file (for example, `My-Cool-App-v1.0.apk`).
4. Scroll down and click **Commit changes**.
5. Wait about 15–30 seconds for the **Update APK Manifest & Build** GitHub Action to finish. It will automatically:
   - Scan `apks/` for all `.apk` files (and move any `.apk` dropped directly into the top level of `build/` into `apks/`).
   - Extract the clean **App Name** (using `aapt2`/`aapt` when available, otherwise formatting the filename) and **version**.
   - Calculate the exact file **size** (e.g., `14.2 MB`).
   - Record each APK's last updated date from Git history.
   - Regenerate **`apps.json`** in the repository root.
   - Sync `index.html`, `style.css`, `script.js`, `apps.json`, and `apks/` into **`build/`**, removing any deleted APKs.
   - Commit and push the updated `apps.json` and `build/` directory back to the repository.

To **remove** an app, delete the `.apk` file from `apks/` on GitHub and commit. The Action removes it from `apps.json` and `build/apks/` automatically.

### Enable Workflow Push Permission (One-Time Setup)

In your GitHub repository, go to **Settings → Actions → General → Workflow permissions**, select **Read and write permissions**, and click **Save**.

## Local Testing

You can run the manifest generator locally with Python 3 (no extra packages needed):

```bash
python3 scripts/generate_manifest.py
```

And preview the site locally:

```bash
python3 -m http.server 8000
```

## Hosting & Deployment

You can point any static hosting platform to **either** the repository root (`.`) **or** the auto-synced **`build/`** folder.

- **GitHub Pages**: Go to **Settings → Pages → Build and deployment → Source: Deploy from a branch**, pick `main`, and select `/ (root)`.
- **Vercel**: Import the repo with **Framework Preset: Other**, leave the Build Command empty, and set **Output Directory** to `.` or `build`.
- **Netlify**: Import the repo, leave the Build Command empty, and set **Publish directory** to `.` or `build`.

---

*All apps and this website are made by Garvit Gupta.*
