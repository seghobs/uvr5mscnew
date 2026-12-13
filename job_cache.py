"""Retire a completed job's shared cache while holding its exclusive lock."""
from contextlib import contextmanager
import logging
from pathlib import Path
import re
import shutil
import time

from studio_build import build_lock


@contextmanager
def job_cache(root, category, key, *, retire=True, blocking=True):
    root = Path(root).resolve()
    if category not in ('separation_chunks', 'karaoke_blocks') or not re.fullmatch(r'[0-9a-f]{64}', key):
        raise ValueError('Geçersiz iş önbelleği')
    folder = root/'cache'/category/key
    with build_lock(root, f'{category}-{key}.lock', blocking=blocking):
        if folder.resolve() != folder:
            raise ValueError('İş önbelleği proje dışına yönlendiriliyor')
        yield folder
        if retire:
            try:
                if folder.resolve() == folder:
                    shutil.rmtree(folder)
            except FileNotFoundError:
                pass
            except OSError:
                logging.warning('İş önbelleği temizlenemedi: %s', folder, exc_info=True)


def prune_stale_job_caches(root, category, *, now=None):
    """Expire unused job data after a week, using the same lock as its writer."""
    if category not in ('separation_chunks', 'karaoke_blocks'):
        raise ValueError('Geçersiz iş önbelleği')
    parent = Path(root).resolve() / 'cache' / category
    if parent.resolve() != parent or not parent.is_dir():
        return
    cutoff = (time.time() if now is None else now) - 7 * 24 * 3600
    for candidate in parent.iterdir():
        if not re.fullmatch(r'[0-9a-f]{64}', candidate.name):
            continue
        try:
            with job_cache(root, category, candidate.name, retire=False, blocking=False) as folder:
                if not folder.is_dir() or folder.stat().st_mtime >= cutoff:
                    continue
                # Legacy writers may update an existing file without touching the directory.
                if any(item.lstat().st_mtime >= cutoff for item in folder.rglob('*')):
                    continue
                shutil.rmtree(folder)
        except (BlockingIOError, FileNotFoundError, ValueError):
            continue
        except OSError:
            logging.warning('Eski iş önbelleği temizlenemedi: %s', candidate.name, exc_info=True)
