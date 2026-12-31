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

### Option A: Large APKs (up to 2 GB) — GitHub Releases (Recommended)

GitHub's regular folder upload caps files at 25 MB, so use **Releases** for larger APKs right in your browser:

1. Open your repository on GitHub.
2. Click **Releases** (on the right side) → **Create a new release** (or **Draft a new release**).
3. Enter a tag (e.g., `v1.0` or `apps-2026`) and title, then **drag and drop** your `.apk` file(s) into the **Attach binaries** box (up to **2 GB** per file).
4. Click **Publish release**.
5. Wait 15–30 seconds for the **Update APK Manifest & Build** GitHub Action to run—it automatically pulls your release APKs (name, exact size, date, and direct CDN download link) into `apps.json` and `build/`.

To **remove** a release APK, edit or delete the release (or delete just that `.apk` asset) and the workflow updates the site automatically.

### Option B: Small APKs (under 25 MB) — `apks/` Folder

1. Open the **`apks/`** folder on GitHub.
2. Click **Add file → Upload files**, drag and drop your `.apk` (for example, `My-Cool-App-v1.0.apk`), and click **Commit changes**.
3. The GitHub Action scans `apks/`, extracts the app name (via `aapt2`/`aapt` when available, otherwise from the filename), calculates the exact file size, regenerates `apps.json`, and syncs everything into `build/`.

To **remove** an app, delete the `.apk` file from `apks/` on GitHub and commit.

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
