#!/usr/bin/env python3
"""
Generate & slice realistic tilt-shift miniature city landmark atlases into public/city/*.webp
and write src/city/cityManifest.json.

Credentials are read ONLY from environment variables (never hardcoded):
  IMG_API_BASE (default: https://api.openai.com/v1)
  IMG_API_KEY  (required)
  IMG_MODEL    (default: gpt-image-2.6)
"""

from __future__ import annotations

import base64
import collections
import io
import json
import os
import sys
import urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CITY_ART_DIR = ROOT / "public" / "city"
RAW_DIR = Path(os.environ.get("CITY_RAW_DIR", "/tmp/tongzhou_raw_art"))
OUT_MANIFEST = ROOT / "src" / "city" / "cityManifest.json"

API_BASE = os.environ.get("IMG_API_BASE", "https://api.openai.com/v1").rstrip("/")
API_KEY = os.environ.get("IMG_API_KEY", "")
MODEL = os.environ.get("IMG_MODEL", "gpt-image-2.6")

STYLE_PREFIX = (
    "Photorealistic tilt-shift architectural scale model photography, strict isometric 3/4 aerial angle "
    "(45 degree top-down diorama view), ultra-sharp realistic real-world building textures, crisp glass reflections, "
    "natural Beijing sunny afternoon light from top-left, subtle soft miniature diorama depth. "
    "NOT cartoon, NOT pixel art, NOT flat vector, NOT watercolor sketch — look like a real museum-grade "
    "architectural miniature photograph. "
    "Layout: EXACT 2x2 grid (2 columns, 2 rows) of 4 completely isolated objects with generous pure solid white "
    "#FFFFFF empty margin around each object. NO grid lines, NO borders, NO captions, NO text overlays, "
    "NO floor slab extending to edges."
)

SHEETS: list[tuple[str, str, list[str]]] = [
    (
        "tongzhou_landmarks_a",
        STYLE_PREFIX
        + " 4 iconic real-world landmarks of Tongzhou District, Beijing:\n"
        + "Top-Left: Universal Beijing Resort iconic entrance plaza featuring the famous giant spinning blue-and-gold "
        + "UNIVERSAL globe fountain surrounded by water jets, the classic grand cream curved entrance archway, and "
        + "a distant fairytale Gothic castle spire behind it.\n"
        + "Top-Right: Wanli Wangfujing WellTown Outlets in Tongzhou Beijing — iconic futuristic white terraced "
        + "vertical-garden shopping mall complex with three huge UFO-shaped circular glass skylight domes on the roof, "
        + "terraced green balconies, and a sleek corner naked-eye 3D LED display screen.\n"
        + "Bottom-Left: Modern Chinese Grade-A hospital complex (Dongzhimen Hospital Tongzhou Campus / Taiyiyuan East) — "
        + "clean warm-white and sky-blue glass curtain-wall medical tower blending subtle traditional Chinese pitched-eave "
        + "accents, a prominent red medical cross emblem on the facade, curved glass entrance canopy, and tiny parked ambulances.\n"
        + "Bottom-Right: Randeng Pagoda (Randengfo Sheli Pagoda) of Tongzhou Beijing — authentic ancient 13-tier octagonal "
        + "Chinese brick pagoda with dense upturned dark-grey tiled eaves, vermilion lower sanctuary wall, ornate bronze "
        + "spire finial, and a small red-walled courtyard with dark cypress trees.",
        ["universal_resort", "wanli_outlets", "taiyiyuan_east", "randeng_pagoda"],
    ),
    (
        "tongzhou_landmarks_b",
        STYLE_PREFIX
        + " 4 iconic modern cultural & CBD landmarks of Beijing Municipal Administrative Center (Tongzhou):\n"
        + "Top-Left: Beijing Library (Forest of Knowledge in Tongzhou) — iconic sweeping undulating golden-wood "
        + "ginkgo-leaf shaped cantilevered roof over ultra-transparent full-height glass curtain walls showing "
        + "warm terraced wooden book hills inside.\n"
        + "Top-Right: Grand Canal Museum of Beijing (Boat of the Canal) — sleek contemporary museum featuring a dramatic "
        + "billowing pure-white curved sailboat-shaped roof above reflective glass facades and stone plaza.\n"
        + "Bottom-Left: Beijing Performing Arts Centre (Cultural Granary in Tongzhou) — iconic modern opera house with "
        + "dramatic folded pitched bronze-metallic granary roofs and soaring warm glass lobby walls.\n"
        + "Bottom-Right: Beijing Tongzhou Grand Canal CBD modern glass skyscraper cluster (inspired by New Everbright Center "
        + "and Rainbow Gate) — three sleek staggered blue-silver reflective glass curtain-wall office towers with modern podium.",
        ["beijing_library", "canal_museum", "art_center", "canal_cbd"],
    ),
    (
        "tongzhou_urban",
        STYLE_PREFIX
        + " 4 realistic Beijing Tongzhou urban miniature assets:\n"
        + "Top-Left: Realistic Beijing modern residential apartment building block (Tongzhou community high-rise) — "
        + "warm cream and light terracotta modern high-rise slab apartment with neat glass balconies, air-conditioner grilles, and landscaped courtyard.\n"
        + "Top-Right: Authentic old Tongzhou Beijing grey-brick Siheyuan courtyard house — traditional dark grey tile pitched roofs, "
        + "brick courtyard walls, vermilion wooden gate, and a small autumn tree inside.\n"
        + "Bottom-Left: Realistic Beijing Subway Batong Line elevated metro station — sleek silver-white curved steel-and-glass "
        + "elevated station canopy supported on concrete viaduct piers with a classic red-and-white Beijing metro train docked at the platform.\n"
        + "Bottom-Right: Photorealistic Beijing golden autumn ginkgo tree & graceful weeping willow cluster — two lush, crisp "
        + "architectural scale-model trees (one bright golden-yellow Beijing ginkgo, one fresh green canal willow) isolated on white.",
        ["modern_apartment", "beijing_siheyuan", "batong_station", "beijing_ginkgo_trees"],
    ),
]


def call_image_api(prompt: str, name: str) -> bytes:
    if not API_KEY:
        raise RuntimeError("IMG_API_KEY env var is required")

    url = f"{API_BASE}/images/generations"
    payload: dict = {
        "model": MODEL,
        "prompt": prompt,
        "size": "1024x1024",
        "n": 1,
    }
    # Try transparent background first if supported, otherwise fall back gracefully to white matte
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "TinyTerrarium-ArtGen/1.0",
        },
        method="POST",
    )
    print(f"[city-art] Generating {name} via {MODEL}...", flush=True)
    with urllib.request.urlopen(req, timeout=180) as resp:
        raw = resp.read().decode("utf-8")
    data = json.loads(raw)
    item = data["data"][0]
    if "b64_json" in item and item["b64_json"]:
        return base64.b64decode(item["b64_json"])
    if "url" in item and item["url"]:
        img_req = urllib.request.Request(item["url"], headers={"User-Agent": "TinyTerrarium-ArtGen/1.0"})
        with urllib.request.urlopen(img_req, timeout=120) as r:
            return r.read()
    raise RuntimeError(f"Unexpected response payload for {name}: {raw[:300]}")


def remove_white_bg_flood(img: Image.Image) -> Image.Image:
    """
    Remove near-white exterior background using edge flood-fill while preserving
    pure white architectural roofs/facades inside the building silhouettes!
    """
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_bg_like(r: int, g: int, b: int, a: int) -> bool:
        if a < 16:
            return True
        # Near-white and low-chroma neutral light grey matte
        mx = max(r, g, b)
        mn = min(r, g, b)
        return mx >= 232 and mn >= 224 and (mx - mn) <= 18

    visited = bytearray(w * h)
    q = collections.deque()

    # Seed from all 4 outer borders + the exact center cross (2x2 gutter)
    for x in range(w):
        for y in (0, 1, h - 2, h - 1, h // 2 - 1, h // 2):
            if 0 <= y < h:
                r, g, b, a = px[x, y]
                if is_bg_like(r, g, b, a):
                    idx = y * w + x
                    if not visited[idx]:
                        visited[idx] = 1
                        q.append((x, y))
    for y in range(h):
        for x in (0, 1, w - 2, w - 1, w // 2 - 1, w // 2):
            if 0 <= x < w:
                r, g, b, a = px[x, y]
                if is_bg_like(r, g, b, a):
                    idx = y * w + x
                    if not visited[idx]:
                        visited[idx] = 1
                        q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, a = px[nx, ny]
                    if is_bg_like(r, g, b, a):
                        visited[idx] = 1
                        q.append((nx, ny))

    # Anti-halo feather pass on 1px silhouette fringe bordering transparency
    fringe = []
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if (
                px[x - 1, y][3] == 0
                or px[x + 1, y][3] == 0
                or px[x, y - 1][3] == 0
                or px[x, y + 1][3] == 0
            ):
                lum = (r + g + b) / 3
                if lum > 208 and max(r, g, b) - min(r, g, b) < 28:
                    na = max(0, int(a * (245 - lum) / 40))
                    fringe.append((x, y, (r, g, b, na)))
    for x, y, val in fringe:
        px[x, y] = val

    return rgba


def process_and_pack(name: str, raw_bytes: bytes, ids: list[str]) -> dict:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    CITY_ART_DIR.mkdir(parents=True, exist_ok=True)
    raw_path = RAW_DIR / f"{name}_raw.png"
    raw_path.write_bytes(raw_bytes)

    im = Image.open(io.BytesIO(raw_bytes)).convert("RGBA")
    cleaned = remove_white_bg_flood(im)
    w, h = cleaned.size
    hw, hh = w // 2, h // 2

    out_webp = CITY_ART_DIR / f"{name}.webp"
    cleaned.save(out_webp, format="WEBP", quality=90, method=6)

    # Re-open saved webp to compute exact tight bounding boxes for the 2x2 cells
    final_im = Image.open(out_webp).convert("RGBA")
    px = final_im.load()
    frames = {}
    cells = [
        (0, 0, hw, hh),
        (hw, 0, w, hh),
        (0, hh, hw, h),
        (hw, hh, w, h),
    ]
    for fid, (x0, y0, x1, y1) in zip(ids, cells):
        l, u, r, b = x1, y1, x0, y0
        for yy in range(y0, y1):
            for xx in range(x0, x1):
                if px[xx, yy][3] >= 60:
                    if xx < l: l = xx
                    if xx > r: r = xx
                    if yy < u: u = yy
                    if yy > b: b = yy
        if r < l or b < u:
            l, u, r, b = x0 + 8, y0 + 8, x1 - 8, y1 - 8
        frames[fid] = {
            "sheet": name,
            "x": l,
            "y": u,
            "w": r - l + 1,
            "h": b - u + 1,
        }
    print(f"[city-art] Saved {out_webp.name} ({os.path.getsize(out_webp)//1024}KB) -> {list(frames.keys())}", flush=True)
    return frames


def main() -> None:
    manifest: dict = {}
    only = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    if OUT_MANIFEST.exists():
        try:
            manifest = json.loads(OUT_MANIFEST.read_text(encoding="utf-8"))
        except Exception:
            manifest = {}

    for name, prompt, ids in SHEETS:
        if only and name not in only:
            continue
        raw = call_image_api(prompt, name)
        frames = process_and_pack(name, raw, ids)
        manifest.update(frames)

    OUT_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    OUT_MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[city-art] Wrote manifest to {OUT_MANIFEST} ({len(manifest)} sprites)", flush=True)


if __name__ == "__main__":
    main()
