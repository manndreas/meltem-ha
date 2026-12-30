"""Parallel WebP encoding, re-optimization, and dark-mode bottom-margin framing audit."""

from __future__ import annotations

import io
import os
from concurrent.futures import ProcessPoolExecutor
from itertools import repeat
from pathlib import Path
from typing import Final, Protocol

from tools._atomic_io import write_bytes_atomic

WEBP_LOSSLESS_QUALITY: Final = 90
WEBP_LOSSY_QUALITY: Final = 88
WEBP_LOSSLESS_METHOD: Final = 6


class _RgbImageLike(Protocol):
    """Minimal Pillow RGB image interface needed by the dark-mode framing audit."""

    @property
    def size(self) -> tuple[int, int]: ...

    def tobytes(self) -> bytes: ...


class _SavableRgbImageLike(_RgbImageLike, Protocol):
    """Context-managed Pillow RGB image returned by ``Image.convert('RGB')``."""

    def __enter__(self) -> _SavableRgbImageLike: ...

    def __exit__(self, *args: object) -> object: ...

    def save(
        self,
        fp: io.BytesIO,
        format: str | None = None,
        *,
        lossless: bool = ...,
        quality: int = ...,
        method: int = ...,
    ) -> None: ...


class _ConvertibleImageLike(Protocol):
    """Minimal Pillow image interface accepted by ``_encode_rgb_webp_and_audit``."""

    def convert(self, mode: str) -> _SavableRgbImageLike: ...


type _DarkAudit = tuple[str, int, int, int]
type _EncodeResult = tuple[int, int, _DarkAudit | None]


def _audit_dark_rgb(name: str, rgb: _RgbImageLike) -> _DarkAudit | None:
    """Measure trailing uniform-color rows at the bottom of a dark-mode image using row bytes."""
    if not name.endswith("-dark.webp"):
        return None
    w, h = rgb.size
    if w <= 0 or h <= 0:
        return None
    raw = memoryview(rgb.tobytes())
    stride = w * 3
    bg = raw[(h * stride) - 3 : h * stride]
    step = max(1, w // 40)
    sample_offsets = tuple(x * 3 for x in range(0, w, step))
    empty_bottom = 0
    for y in range(h - 1, -1, -1):
        row_start = y * stride
        if all(raw[row_start + off : row_start + off + 3] == bg for off in sample_offsets):
            empty_bottom += 1
        else:
            break
    return (name, w, h, empty_bottom)


def _encode_rgb_webp_and_audit(
    img: _ConvertibleImageLike, name: str, *, lossless: bool = True
) -> tuple[bytes, _DarkAudit | None]:
    """Encode an open Pillow image to RGB WebP bytes and run the dark framing audit."""
    with img.convert("RGB") as rgb:
        buf = io.BytesIO()
        rgb.save(
            buf,
            format="WEBP",
            lossless=lossless,
            quality=WEBP_LOSSLESS_QUALITY if lossless else WEBP_LOSSY_QUALITY,
            method=WEBP_LOSSLESS_METHOD,
        )
        return buf.getvalue(), _audit_dark_rgb(name, rgb)


def _encode_webp_and_audit_worker(
    png_bytes: bytes, path_str: str, lossless: bool = True
) -> _EncodeResult:
    """Top-level picklable worker: encode raw PNG bytes to RGB WebP and audit dark framing."""
    from PIL import Image

    path = Path(path_str)
    with Image.open(io.BytesIO(png_bytes)) as img:
        data, audit = _encode_rgb_webp_and_audit(img, path.name, lossless=lossless)
    write_bytes_atomic(path, data)
    return len(png_bytes), len(data), audit


def _reoptimize_webp_and_audit_worker(path_str: str, lossless: bool = True) -> _EncodeResult:
    """Top-level picklable worker: re-encode an existing WebP in place and audit dark framing."""
    from PIL import Image

    path = Path(path_str)
    before = path.stat().st_size
    with Image.open(path) as img:
        data, audit = _encode_rgb_webp_and_audit(img, path.name, lossless=lossless)
    if len(data) < before:
        write_bytes_atomic(path, data)
        return before, len(data), audit
    return before, before, audit


def _create_image_executor(max_tasks: int | None = None) -> ProcessPoolExecutor:
    """Use a process pool to encode WebP across CPU cores without GIL contention."""
    max_workers = max(1, min(os.cpu_count() or 4, 8))
    if max_tasks is not None:
        max_workers = max(1, min(max_workers, max_tasks))
    return ProcessPoolExecutor(max_workers=max_workers)


def _report_optimization_and_audit(results: list[_EncodeResult], *, lossless: bool = True) -> None:
    """Print WebP compression savings and dark-mode bottom-margin audit results."""
    if not results:
        return
    total_before = sum(b for b, _, _ in results)
    total_after = sum(a for _, a, _ in results)
    saved_pct = (100.0 * (total_before - total_after) / total_before) if total_before else 0.0
    mode_label = "lossless RGB" if lossless else f"lossy q={WEBP_LOSSY_QUALITY}"
    print(
        f"Encoded {len(results)} WebPs ({mode_label}): "
        f"{total_before / 1024:.0f} KB -> {total_after / 1024:.0f} KB (-{saved_pct:.0f}%)"
    )
    audits = sorted((a for _, _, a in results if a is not None), key=lambda item: item[0])
    if audits:
        print("Screenshot framing audit (dark mode):")
        for name, w, h, empty_bottom in audits:
            flag = " [WARN: >80px blank bottom]" if empty_bottom > 80 else ""
            print(f"  {name:<39} {w:4d}x{h:<4d} (bottom margin ~{empty_bottom:3d}px){flag}")


def _optimize_screenshots(directory: Path, *, lossless: bool = True) -> None:
    """Re-optimize and audit all generated light/dark WebP screenshots in ``directory``."""
    targets = sorted(
        p for p in directory.glob("*.webp") if p.name.endswith(("-light.webp", "-dark.webp"))
    )
    if not targets:
        return
    with _create_image_executor(max_tasks=len(targets)) as executor:
        results = list(
            executor.map(
                _reoptimize_webp_and_audit_worker,
                (str(p) for p in targets),
                repeat(lossless),
            )
        )
    _report_optimization_and_audit(results, lossless=lossless)
