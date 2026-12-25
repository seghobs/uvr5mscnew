import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
from render_history import history, record_export


@patch('render_history.inspect_video', return_value={})
class HistoryTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.clip = self.root / "Gökhan Türkmen - Sen İstanbul'sun ( orjinal karaoke ) (2).mp4"
        self.clip.write_bytes(b'video')
        self.req = SimpleNamespace(inst_file='a.wav',artist='Gökhan Türkmen',title="Sen İstanbul'sun")

    def find(self, project='a.wav'):
        return history(self.root, project, self.req.artist, self.req.title)

    def test_legacy(self, probe):
        (self.root / "Gökhan Türkmen - Sen İstanbul'sun Remix.mp4").write_bytes(b'other')
        (self.root / "Gökhan Türkmen - Sen İstanbul'sun.mp4").touch()
        rows = self.find()
        self.assertEqual([r['file'] for r in rows], [self.clip.name])
        self.assertFalse(rows[0]['matched'])

    def test_exact_project(self, probe):
        record_export(self.clip, self.req)
        self.assertFalse(self.find('b.wav'))
        self.assertTrue(history(self.root,'a.wav','new','title')[0]['matched'])
        self.clip.write_bytes(b'replaced')
        self.assertFalse(self.find())
        self.clip.unlink()
        self.assertFalse(self.find())
