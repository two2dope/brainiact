"""Unit tests for mascot spritesheet chroma-key, framing, atlas generation, and manifest schema."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import extract_mascot_spritesheet as ems


class MascotSpritesheetTests(unittest.TestCase):
    def test_chroma_key_and_despill_clears_green_and_preserves_mascot(self) -> None:
        arr = np.zeros((100, 100, 4), dtype=np.uint8)
        # Studio green screen across full frame
        arr[:, :] = [20, 215, 30, 255]
        # Dark carbon-fiber mascot body + glowing amber core in center
        arr[25:75, 25:75] = [40, 48, 56, 255]
        arr[40:60, 40:60] = [255, 165, 20, 255]
        # 1px green-spill edge around body
        arr[24, 25:75] = [40, 120, 45, 255]

        cutout = ems.chroma_key_and_despill(arr)
        self.assertEqual(cutout.mode, "RGBA")
        out = np.asarray(cutout)

        # Corner green screen must become transparent
        self.assertEqual(int(out[5, 5, 3]), 0)
        # Center amber core must remain opaque and untouched in color
        self.assertEqual(int(out[50, 50, 3]), 255)
        self.assertGreater(int(out[50, 50, 0]), 240)
        # Spill edge must not exceed average of R and B plus spill_tol
        r_e, g_e, b_e, _ = [int(v) for v in out[24, 50]]
        self.assertLessEqual(g_e, 0.5 * (r_e + b_e) + 10)

    def test_build_strip_atlas_packs_horizontal_frames_with_shared_bbox(self) -> None:
        frames: list[Image.Image] = []
        for dx in (0, 6, 12):
            im = Image.new("RGBA", (120, 120), (0, 0, 0, 0))
            for y in range(30, 80):
                for x in range(30 + dx, 70 + dx):
                    im.putpixel((x, y), (0, 240, 255, 255))
            frames.append(im)

        bbox = ems.compute_stabilized_bbox(frames, padding_ratio=0.1)
        atlas = ems.build_strip_atlas(frames, frame_size=160, bbox=bbox)
        self.assertEqual(atlas.size, (480, 160))
        self.assertEqual(atlas.mode, "RGBA")
        # Each tile should contain visible cyan pixels
        arr = np.asarray(atlas)
        for i in range(3):
            tile = arr[:, i * 160 : (i + 1) * 160, 3]
            self.assertGreater(int(np.count_nonzero(tile > 200)), 100)

    def test_manifest_and_lab_generation_schema(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            out_dir = tmp_path / "spritesheets"
            out_dir.mkdir(parents=True)
            lab_path = tmp_path / "lab.html"

            tile = Image.new("RGBA", (64, 64), (255, 160, 0, 255))
            atlas = ems.build_strip_atlas([tile, tile], frame_size=64, bbox=(0, 0, 64, 64))
            atlas_file = out_dir / "idle.webp"
            anim_file = out_dir / "idle-anim.webp"
            atlas.save(atlas_file, format="WEBP", quality=78)
            tile.save(anim_file, format="WEBP", save_all=True, append_images=[tile], duration=125, loop=0)

            manifest = {
                "source_video": "dummy.mp4",
                "frame_size": 64,
                "fps": 8.0,
                "quality": 78,
                "shared_bbox": [0, 0, 64, 64],
                "clips": {
                    "idle": {
                        "label": "Idle",
                        "note": "Test clip",
                        "start_sec": 0.0,
                        "duration_sec": 0.25,
                        "frame_count": 2,
                        "frame_size": 64,
                        "atlas_file": "idle.webp",
                        "anim_file": "idle-anim.webp",
                        "atlas_bytes": atlas_file.stat().st_size,
                        "anim_bytes": anim_file.stat().st_size,
                        "width": 128,
                        "height": 64,
                        "bbox": [0, 0, 64, 64],
                    }
                },
                "totals": {
                    "atlas_bytes": atlas_file.stat().st_size,
                    "anim_bytes": anim_file.stat().st_size,
                },
            }
            (out_dir / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            ems.build_offline_lab_html(manifest, out_dir, lab_path)

            loaded = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
            self.assertIn("idle", loaded["clips"])
            self.assertEqual(loaded["clips"]["idle"]["frame_count"], 2)
            html = lab_path.read_text(encoding="utf-8")
            self.assertIn("data:image/webp;base64,", html)
            self.assertNotIn("https://", html)


if __name__ == "__main__":
    unittest.main()
