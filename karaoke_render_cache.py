"""Reuse successful karaoke exports without creating another media copy."""

import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile


def _sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def render_cache_key(root, audio, request):
    try:
        build = json.loads((root / ".runtime/frontend-build.json").read_text(encoding="utf-8"))
        renderer = _sha256(root / "frontend/scripts/render-karaoke-scene.mjs")
        audio_hash = _sha256(audio)
    except (OSError, ValueError):
        return None
    if not isinstance(build, dict) or not build.get("digest"):
        return None
    inputs = [build["digest"], renderer, audio_hash, request]
    return hashlib.sha256(json.dumps(inputs, sort_keys=True).encode("utf-8")).hexdigest()


def find_cached_video(cache, output_dir, key):
    if key is None:
        return None
    try:
        entry = json.loads((cache / f"{key}.json").read_text(encoding="utf-8"))
        name = entry["file"]
        if Path(name).name != name or not name.lower().endswith(".mp4"):
            return None
        path = output_dir / name
        if path.is_symlink() or not path.is_file() or path.stat().st_size != entry["size"]:
            return None
        return path if _sha256(path) == entry["sha256"] else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def remember_video(cache, path, key):
    if key is None:
        return
    temporary = None
    try:
        entry = {"file": path.name, "size": path.stat().st_size, "sha256": _sha256(path)}
        cache.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=cache, delete=False, mode="w", encoding="utf-8") as file:
            temporary = Path(file.name)
            json.dump(entry, file)
        temporary.replace(cache / f"{key}.json")
    except OSError:
        # An unavailable cache must not turn a successful export into an error.
        pass
    finally:
        if temporary is not None:
            try:
                temporary.unlink(missing_ok=True)
            except OSError:
                pass
