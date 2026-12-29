#!/usr/bin/env python3
"""
Preprocess public/art/*.webp atlases offline:
1. Optionally (--matte) apply alpha-matte threshold (matching illustrations.ts) so night backgrounds never show faint boxes.
2. Compute exact tight bounding boxes for all 4x4 frames per sheet.
3. Generate compact 1/4-scale 1-bit hit-test masks (base64) into src/render/artManifest.json.

Running this offline eliminates ~9M-pixel getImageData/putImageData CPU scans
and duplicate HTMLCanvasElement backing stores at app startup.
"""

from __future__ import annotations

import base64
import json
import math
import os
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART_DIR = ROOT / "public" / "art"
OUT_MANIFEST = ROOT / "src" / "render" / "artManifest.json"

MASK_SCALE = 4

SHEETS: dict[str, dict] = {
    "town": {"x": [0, 314, 627, 936, 1254], "y": [0, 306, 612, 936, 1254], "cut": 0},
    "districts": {"x": [0, 313, 628, 942, 1254], "y": [0, 310, 612, 934, 1254], "cut": 0},
    "residences": {"x": [0, 317, 630, 940, 1254], "y": [0, 311, 621, 932, 1254], "cut": 0},
    "homes":   {"x": [0, 322, 638, 950, 1269], "y": [0, 303, 618, 932, 1240], "cut": 20},
    "civic":   {"x": [0, 305, 624, 942, 1245], "y": [0, 309, 630, 942, 1263], "cut": 26},
    "regions": {"x": [0, 444, 887, 1330, 1774], "y": [0, 224, 442, 663, 887], "cut": 184},
    "scenic":  {"x": [0, 444, 887, 1330, 1774], "y": [0, 220, 441, 661, 887], "cut": 114},
    "props":   {"x": [0, 444, 887, 1330, 1774], "y": [0, 229, 444, 661, 887], "cut": 32},
    "nature":  {"x": [0, 311, 627, 940, 1254], "y": [0, 314, 629, 949, 1254], "cut": 58},
    "sealandmarks": {"x": [0, 256, 512, 768, 1024], "y": [0, 256, 512], "cut": 0},
}


def process_sheet(name: str, cfg: dict, rewrite_webp: bool = False) -> dict:
    path = ART_DIR / f"{name}.webp"
    if not path.exists():
        raise FileNotFoundError(path)

    img = Image.open(path).convert("RGBA")
    w_img, h_img = img.size
    cut = cfg["cut"]

    # Apply identical soft alpha cut offline
    px = bytearray(img.tobytes())
    changed = 0
    for i in range(3, len(px), 4) if rewrite_webp and cut else ():
        a = px[i]
        if a < cut:
            na = 0
        elif a < cut + 40:
            na = int(a * (a - cut) / 40)
        else:
            na = a
        if na != a:
            px[i] = na
            changed += 1

    if rewrite_webp and changed > 0:
        clean = Image.frombytes("RGBA", (w_img, h_img), bytes(px))
        clean.save(path, format="WEBP", quality=88, method=6)
        # Re-read the saved webp so bounds & masks match the decoded runtime pixels exactly
        img = Image.open(path).convert("RGBA")
        px = bytearray(img.tobytes())

    cols = len(cfg["x"]) - 1
    rows = len(cfg["y"]) - 1
    xs = [round(u * w_img / cfg["x"][cols]) for u in cfg["x"]]
    ys = [round(v * h_img / cfg["y"][rows]) for v in cfg["y"]]

    frames = []
    for r in range(rows):
        for c in range(cols):
            l, u = xs[c + 1], ys[r + 1]
            right, bottom = xs[c], ys[r]
            for j in range(ys[r], ys[r + 1]):
                row_off = j * w_img
                for k in range(xs[c], xs[c + 1]):
                    if px[4 * (row_off + k) + 3] < 140:
                        continue
                    if k < l:
                        l = k
                    if k > right:
                        right = k
                    if j < u:
                        u = j
                    if j > bottom:
                        bottom = j
            if right < l or bottom < u:
                raise RuntimeError(f"Empty sprite at {name} r={r} c={c}")

            fw = right - l + 1
            fh = bottom - u + 1
            mw = max(1, math.ceil(fw / MASK_SCALE))
            mh = max(1, math.ceil(fh / MASK_SCALE))
            mask = bytearray(math.ceil(mw * mh / 8))
            for mj in range(mh):
                sy0 = u + mj * MASK_SCALE
                sy1 = min(u + fh, sy0 + MASK_SCALE)
                for mk in range(mw):
                    sx0 = l + mk * MASK_SCALE
                    sx1 = min(l + fw, sx0 + MASK_SCALE)
                    hit = False
                    for sy in range(sy0, sy1):
                        row_off = sy * w_img
                        for sx in range(sx0, sx1):
                            if px[4 * (row_off + sx) + 3] > 100:
                                hit = True
                                break
                        if hit:
                            break
                    if hit:
                        idx = mj * mw + mk
                        mask[idx >> 3] |= 1 << (idx & 7)

            frames.append({
                "x": l,
                "y": u,
                "w": fw,
                "h": fh,
                "mw": mw,
                "mh": mh,
                "m": base64.b64encode(bytes(mask)).decode("ascii"),
            })

    print(f"[preprocess-art] {name}.webp ({w_img}x{h_img}, {os.path.getsize(path)//1024}KB): {len(frames)} frames, alpha adjusted={changed}")
    return {"w": w_img, "h": h_img, "maskScale": MASK_SCALE, "frames": frames}


def main() -> None:
    import argparse
    parser = argparse.ArgumentParser(description="Index finished atlases without re-encoding their WebP pixels.")
    parser.add_argument("--sheet", choices=SHEETS, help="Update one sheet only")
    parser.add_argument("--matte", action="store_true", help="Apply edge cut once to a fresh export")
    args = parser.parse_args()
    manifest = json.loads(OUT_MANIFEST.read_text()) if args.sheet and OUT_MANIFEST.exists() else {}
    for name, cfg in SHEETS.items():
        if not args.sheet or name == args.sheet:
            manifest[name] = process_sheet(name, cfg, rewrite_webp=args.matte)
    OUT_MANIFEST.write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf-8")
    print(f"[preprocess-art] Wrote {OUT_MANIFEST} ({os.path.getsize(OUT_MANIFEST)//1024}KB)")


if __name__ == "__main__":
    main()
