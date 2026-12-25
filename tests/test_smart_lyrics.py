import unittest
from unittest.mock import patch
from types import SimpleNamespace
from lyric_sources.smart import clean, key, infer_language, recognize, select, terminal_cut
from karaoke_alignment_models import resolve_language


def audio(text, probability=.95):
    return [(key(word),i*.5,i*.5+.45,probability) for i,word in enumerate(text.split())]


class SmartTests(unittest.TestCase):
    def test_partial_last_chorus_requires_confirmed_vocal_end(self):
        lines = ['one bright sky', 'next song line'] * 3
        heard = [('bright', s, s + .3, .9) for s in (1, 11, 21)]
        heard.insert(2, ('next', 16, 16.5, .9))
        self.assertEqual(terminal_cut(lines, heard, [(0, 22)]), 1)
        self.assertEqual(terminal_cut(lines, heard, [(0, 29)]), 0)
        self.assertEqual(terminal_cut(lines, heard, []), 0)
        self.assertEqual(terminal_cut(lines, heard[:2] + heard[3:], [(0, 22)]), 0)

    def test_order_and_coverage(self):
        lines=['one two three four','five six seven eight','nine ten eleven twelve']
        choices=[('partial', lines[:2]),('exact',lines),('reordered',lines[::-1])]
        rows,report=select(choices,audio(' '.join(lines)))
        self.assertEqual(report['selected'],'exact')
        self.assertEqual(report['ranking'][0]['score'],100)
        self.assertEqual([row['text'] for row in rows],lines)

    def test_source_backed_gap_only(self):
        candidates=[('main',['one two three four','eight nine ten eleven']),
                    ('alternate',['five six seven','unrelated ending'])]
        words=audio('one two three four five six seven eight nine ten eleven')
        rows,report=select(candidates,words)
        self.assertEqual(rows[1]['text'],'five six seven')
        self.assertEqual(report['added'],[dict(line=2,source='alternate')])
        words[5]=('six',2.5,2.95,.2)
        self.assertFalse(select(candidates,words)[1]['added'])
        self.assertFalse(select(candidates[:1],words)[1]['added'])

    def test_repeat(self):
        lines=['one two three','four five six','seven eight nine']
        rows,report=select([('main',lines)],audio('one two three four five six four five six seven eight nine'))
        self.assertEqual([row['text'] for row in rows],[lines[0],lines[1],lines[1],lines[2]])
        self.assertEqual(len(set(r['id'] for r in rows)),4)

    def test_reject_other_song_and_silence(self):
        for heard in [[],audio('five six seven eight')]:
            with self.assertRaises(ValueError):
                select([('bad',['one two three four'])],heard)

    def test_language_and_cleanup(self):
        for code,text in [('ru','Москва вокал музыка'),('en','the you your my'),('az','mən sən'),
                          ('kmr','ez tu jî min şev'),('tr','Türkçe şarkı')]:
            self.assertEqual(infer_language([('source',[text])]),code)
        for language in ('tr','en','kmr','az','ru'):
            self.assertEqual(resolve_language(language,[]),language)
        self.assertEqual(clean('[Chorus]\nİlk satır\nSOLO...\n[01:00]İkinci satır'),['İlk satır','İkinci satır'])
        self.assertEqual(key('İSTANBUL'),key('istanbul'))

    @patch('karaoke_interludes.music_evidence',return_value=([[0,10]],[[1,2]],True))
    def test_shared_vocal_pass(self,_):
        calls=[]
        def transcribe(path,**kw):
            calls.append(path)
            words=[SimpleNamespace(word='test',start=i,end=i+.2,probability=.8) for i in (1,6)]
            return [SimpleNamespace(words=words,end=7,text='test')],SimpleNamespace(duration=10)
        words=recognize(SimpleNamespace(transcribe=transcribe),'v','tr',lambda *args:None,'i')
        self.assertEqual(calls,['v'])
        self.assertEqual(len(words),1)
        self.assertEqual(words[0][1],1.0)
