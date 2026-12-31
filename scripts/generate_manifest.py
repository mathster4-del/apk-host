#!/usr/bin/env python3
"""
Generate apps.json from both:
  1. Local APK files inside ./apks
  2. Published GitHub Release APK assets (supports files up to 2 GB)

Zero external Python dependencies required. Optionally uses `aapt` or `aapt2`
when available on PATH to read real application labels and version names directly
from local APK manifests, cleanly falling back to formatted filenames.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from urllib.parse import quote

ROOT_DIR = Path(__file__).resolve().parent.parent
APKS_DIR = ROOT_DIR / "apks"
BUILD_DIR = ROOT_DIR / "build"
BUILD_APKS_DIR = BUILD_DIR / "apks"
MANIFEST_PATH = ROOT_DIR / "apps.json"

SITE_FILES = ("index.html", "style.css", "script.js", "apps.json")

ACRONYMS = {
    "ai": "AI",
    "api": "API",
    "apk": "APK",
    "fm": "FM",
    "gps": "GPS",
    "hd": "HD",
    "mp3": "MP3",
    "pdf": "PDF",
    "qr": "QR",
    "sms": "SMS",
    "tv": "TV",
    "ui": "UI",
    "url": "URL",
    "vpn": "VPN",
}

NOISE_SUFFIX_PATTERN = re.compile(
    r"(?:[\s._-]+(?:release|debug|signed|unsigned|universal|arm64-v8a|armeabi-v7a|x86_64|x86|prod|production))+$",
    re.IGNORECASE,
)

VERSION_SUFFIX_PATTERN = re.compile(
    r"(?:[\s._-]+v?(\d+(?:\.\d+){1,3}))$",
    re.IGNORECASE,
)


def format_size(size_bytes: int) -> str:
    """Format byte size cleanly (e.g., '14.2 MB', '512 KB')."""
    if size_bytes >= 1024 * 1024 * 1024:
        return f"{size_bytes / (1024 ** 3):.2f} GB"
    if size_bytes >= 1024 * 1024:
        return f"{size_bytes / (1024 ** 2):.1f} MB"
    if size_bytes >= 1024:
        return f"{round(size_bytes / 1024)} KB"
    return f"{size_bytes} B"


def parse_name_and_version_from_filename(filename: str) -> Tuple[str, str]:
    """Convert an APK filename like 'My-Cool-App-v1.0.apk' into ('My Cool App', '1.0')."""
    stem = re.sub(r"\.apk$", "", filename, flags=re.IGNORECASE).strip()

    # Repeatedly strip common build tags at the end.
    cleaned = NOISE_SUFFIX_PATTERN.sub("", stem).strip(" ._-")

    version = ""
    version_match = VERSION_SUFFIX_PATTERN.search(cleaned)
    if version_match:
        version = version_match.group(1)
        cleaned = cleaned[: version_match.start()].strip(" ._-")

    # Strip any remaining trailing build tag exposed after removing the version.
    cleaned = NOISE_SUFFIX_PATTERN.sub("", cleaned).strip(" ._-")

    if not cleaned:
        cleaned = stem

    tokens = [tok for tok in re.split(r"[\s._-]+", cleaned) if tok]
    formatted_words: List[str] = []
    for token in tokens:
        lower = token.lower()
        if lower in ACRONYMS:
            formatted_words.append(ACRONYMS[lower])
        elif token.isupper() and len(token) <= 4:
            formatted_words.append(token)
        else:
            formatted_words.append(token[0].upper() + token[1:])

    return " ".join(formatted_words) or filename, version


def extract_metadata_with_aapt(apk_path: Path) -> Tuple[Optional[str], Optional[str]]:
    """Optionally read app label and versionName via aapt2/aapt if installed."""
    tool = shutil.which("aapt2") or shutil.which("aapt")
    if not tool:
        return None, None

    try:
        result = subprocess.run(
            [tool, "dump", "badging", str(apk_path)],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        if result.returncode != 0 or not result.stdout:
            return None, None

        label: Optional[str] = None
        version: Optional[str] = None

        label_match = re.search(r"application-label:'([^']+)'", result.stdout)
        if label_match:
            label = label_match.group(1).strip()

        version_match = re.search(r"versionName='([^']+)'", result.stdout)
        if version_match:
            version = version_match.group(1).strip()

        return label or None, version or None
    except (OSError, subprocess.SubprocessError):
        return None, None


def get_last_updated_date(apk_path: Path) -> str:
    """Return the APK's last git commit date (YYYY-MM-DD), falling back to file mtime."""
    rel_path = apk_path.relative_to(ROOT_DIR)
    try:
        result = subprocess.run(
            ["git", "log", "-1", "--format=%cs", "--", str(rel_path)],
            cwd=str(ROOT_DIR),
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        date_str = result.stdout.strip()
        if result.returncode == 0 and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_str):
            return date_str
    except (OSError, subprocess.SubprocessError):
        pass

    mtime = apk_path.stat().st_mtime
    return datetime.fromtimestamp(mtime, tz=timezone.utc).strftime("%Y-%m-%d")


def promote_root_build_apks() -> None:
    """
    If someone drops an .apk directly into ./build/ (not ./build/apks/), move it
    into ./apks/ so ./apks/ remains the single source of truth.
    """
    if not BUILD_DIR.exists():
        return
    APKS_DIR.mkdir(parents=True, exist_ok=True)
    for item in BUILD_DIR.iterdir():
        if item.is_file() and item.suffix.lower() == ".apk":
            target = APKS_DIR / item.name
            shutil.move(str(item), str(target))


def fetch_github_release_apks() -> List[Dict[str, object]]:
    """
    Fetch .apk assets from published GitHub Releases for GITHUB_REPOSITORY.
    Supports large APK files up to 2 GB without committing binaries to Git.
    """
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    if not repo or "/" not in repo:
        return []

    token = os.environ.get("GITHUB_TOKEN", "").strip()
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "apk-hub-manifest-generator",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"

    release_apps: List[Dict[str, object]] = []
    page = 1

    while True:
        url = f"https://api.github.com/repos/{repo}/releases?per_page=100&page={page}"
        request = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                releases = json.loads(response.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            print(f"Note: could not fetch GitHub Releases ({exc}); continuing with local apks/.")
            break

        if not isinstance(releases, list) or not releases:
            break

        for release in releases:
            if not isinstance(release, dict) or release.get("draft"):
                continue
            tag = str(release.get("tag_name") or "").strip()
            release_date = str(release.get("published_at") or release.get("created_at") or "")[:10]
            assets = release.get("assets") or []

            for asset in assets:
                if not isinstance(asset, dict):
                    continue
                filename = str(asset.get("name") or "").strip()
                if not filename.lower().endswith(".apk"):
                    continue
                download_url = str(asset.get("browser_download_url") or "").strip()
                if not download_url.startswith("https://"):
                    continue

                size_bytes = int(asset.get("size") or 0)
                updated_at = str(asset.get("updated_at") or release_date)[:10]
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", updated_at):
                    updated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d")

                name, version = parse_name_and_version_from_filename(filename)
                entry: Dict[str, object] = {
                    "name": name,
                    "filename": filename,
                    "size": format_size(size_bytes),
                    "sizeBytes": size_bytes,
                    "downloadUrl": download_url,
                    "lastUpdated": updated_at,
                }
                final_version = version or tag.lstrip("vV") if re.match(r"^v?\d+(?:\.\d+)+$", tag, re.I) else version
                if final_version:
                    entry["version"] = final_version

                release_apps.append(entry)

        if len(releases) < 100:
            break
        page += 1

    return release_apps


def build_manifest() -> Tuple[List[Dict[str, object]], List[str]]:
    """Scan ./apks and GitHub Releases, returning (apps, local_apk_filenames)."""
    APKS_DIR.mkdir(parents=True, exist_ok=True)
    promote_root_build_apks()

    apk_files = sorted(
        (p for p in APKS_DIR.iterdir() if p.is_file() and p.suffix.lower() == ".apk"),
        key=lambda p: p.name.lower(),
    )

    apps: List[Dict[str, object]] = []
    local_filenames: List[str] = []
    seen_filenames = set()

    for apk_path in apk_files:
        filename = apk_path.name
        local_filenames.append(filename)
        seen_filenames.add(filename.lower())
        size_bytes = apk_path.stat().st_size
        fallback_name, fallback_version = parse_name_and_version_from_filename(filename)
        aapt_name, aapt_version = extract_metadata_with_aapt(apk_path)

        entry: Dict[str, object] = {
            "name": aapt_name or fallback_name,
            "filename": filename,
            "size": format_size(size_bytes),
            "sizeBytes": size_bytes,
            "downloadUrl": f"./apks/{quote(filename)}",
            "lastUpdated": get_last_updated_date(apk_path),
        }

        version = aapt_version or fallback_version
        if version:
            entry["version"] = version

        apps.append(entry)

    # Merge GitHub Release APKs (skip only if an identical filename is already in ./apks)
    for release_entry in fetch_github_release_apks():
        rel_filename = str(release_entry["filename"]).lower()
        if rel_filename not in seen_filenames:
            seen_filenames.add(rel_filename)
            apps.append(release_entry)

    # Sort newest first, then alphabetically by app name.
    apps.sort(key=lambda item: str(item["name"]).lower())
    apps.sort(key=lambda item: str(item["lastUpdated"]), reverse=True)
    return apps, local_filenames


def sync_build_directory(local_filenames: List[str]) -> None:
    """Mirror static site assets, apps.json, and local apks/ into ./build."""
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    BUILD_APKS_DIR.mkdir(parents=True, exist_ok=True)

    gitkeep_build = BUILD_DIR / ".gitkeep"
    if not gitkeep_build.exists():
        gitkeep_build.touch()

    for filename in SITE_FILES:
        src = ROOT_DIR / filename
        if src.exists():
            shutil.copy2(src, BUILD_DIR / filename)

    current_apks = set(local_filenames)

    # Copy active local APKs into build/apks/
    for apk_name in sorted(current_apks):
        src_apk = APKS_DIR / apk_name
        dst_apk = BUILD_APKS_DIR / apk_name
        if src_apk.exists():
            if (
                not dst_apk.exists()
                or src_apk.stat().st_size != dst_apk.stat().st_size
                or int(src_apk.stat().st_mtime) != int(dst_apk.stat().st_mtime)
            ):
                shutil.copy2(src_apk, dst_apk)

    # Remove stale APKs deleted from ./apks
    for existing in BUILD_APKS_DIR.iterdir():
        if existing.is_file() and existing.suffix.lower() == ".apk" and existing.name not in current_apks:
            existing.unlink()

    # Keep a .gitkeep if build/apks is empty
    apks_gitkeep = BUILD_APKS_DIR / ".gitkeep"
    if not current_apks:
        apks_gitkeep.touch()
    elif apks_gitkeep.exists():
        apks_gitkeep.unlink()


def main() -> None:
    apps, local_filenames = build_manifest()
    MANIFEST_PATH.write_text(json.dumps(apps, indent=2) + "\n", encoding="utf-8")
    sync_build_directory(local_filenames)
    print(f"Updated apps.json with {len(apps)} APK(s) ({len(local_filenames)} local) and synced build/.")


if __name__ == "__main__":
    main()
