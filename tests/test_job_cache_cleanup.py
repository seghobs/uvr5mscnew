import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

from job_cache import job_cache, prune_stale_job_caches
from studio_restart import prune_restart_builds


class CacheCleanupTests(unittest.TestCase):
    def test_stale_cache_is_removed_but_busy_recent_and_unknown_data_survive(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            parent = root / 'cache' / 'separation_chunks'
            stale, busy, recent, unknown = [parent / name for name in ('a'*64, 'b'*64, 'c'*64, 'notes')]
            now = time.time()
            old = now - 8 * 86400
            for folder in (stale, busy, recent, unknown):
                folder.mkdir(parents=True)
                chunk = folder / '000000.pt'
                chunk.write_bytes(b'test')
                if folder != recent:
                    os.utime(chunk, (old, old))
                os.utime(folder, (old, old))
            with job_cache(root, 'separation_chunks', busy.name, retire=False):
                prune_stale_job_caches(root, 'separation_chunks', now=now)
                self.assertTrue(busy.exists())
            self.assertFalse(stale.exists())
            self.assertTrue(recent.exists())
            self.assertTrue(unknown.exists())

    def test_build_pruning_preserves_active_rollback_and_dev(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            frontend = root / 'frontend'
            active, previous, stale = ['.next-restart-' + char*32 for char in 'abc']
            for name in (active, previous, stale, '.next', '.next-restart-unknown'):
                folder = frontend / name
                folder.mkdir(parents=True)
                (folder / 'BUILD_ID').write_text('build', encoding='utf8')
            with patch('studio_restart.ROOT', root):
                prune_restart_builds(active, previous)
            self.assertFalse((frontend / stale).exists())
            for name in (active, previous, '.next', '.next-restart-unknown'):
                self.assertTrue((frontend / name).is_dir())
