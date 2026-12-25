import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import youtube_studio as yt


class TagTests(unittest.TestCase):
    def test_short_model_output(self):
        tags = yt.karaoke_tags('GÖKHAN TÜRKMEN', "Sen İstanbul’sun",
                               'karaoke, altyapı, Gökhan Türkmen, Sen İstanbul\'sun karaoke')
        self.assertEqual(tags[0], 'gökhan türkmen sen istanbulsun karaoke')
        self.assertIn('gokhan turkmen sen istanbulsun karaoke', tags)
        self.assertIn('sen istanbulsun altyapı', tags)
        self.assertNotIn('karaoke', tags)
        self.assertEqual(len(tags), len(set(tags)))
        self.assertLessEqual(yt.weight(tags), 500)

    def test_suggestions_and_limit(self):
        tags = yt.karaoke_tags('A', 'B', ['B sözleriyle karaoke', 'C karaoke', 'A karaoke '+'x'*500])
        self.assertIn('b sözleriyle karaoke', tags)
        self.assertNotIn('c karaoke', tags)
        self.assertLessEqual(yt.weight(tags), 500)
        self.assertEqual(yt.weight(['a b', 'c']), 7)


class UploadTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        store = patch.object(yt,'STORE',root)
        store.start()
        self.addCleanup(store.stop)
        self.addCleanup(yt.pending_uploads.clear)
        videos = patch.object(yt,'channel_videos',return_value=[])
        self.videos = videos.start()
        self.addCleanup(videos.stop)
        self.video = root/'test.mp4'
        self.video.write_bytes(b'test')
        app = FastAPI()
        app.include_router(yt.router(root))
        self.client = TestClient(app,client=('127.0.0.1',4200))
        self.headers = {'Origin':'http://localhost:3000','X-UVR-Studio':'youtube'}

    def test_origin(self):
        self.assertEqual(self.client.post('/api/youtube/status').status_code,403)

    @patch('googleapiclient.discovery.build')
    def test_channel(self,build):
        response = build.return_value.channels.return_value.list.return_value.execute
        response.return_value = {'items':[{'id':'other'}]}
        with self.assertRaises(HTTPException):
            yt.verified(None)
        response.return_value = {'items':[{'id':yt.CHANNEL}]}
        self.assertIs(yt.verified(None),build.return_value)

    @patch('youtube_studio.publish',return_value={'id':'ok'})
    @patch('youtube_studio.draft',return_value={'title':'A','description':'B','tags':['C']})
    def test_approval(self,draft,publish):
        def prepare(name):
            return self.client.post('/api/youtube/draft',headers=self.headers,
                json=dict(file=name,artist='A',song='S'))
        def upload(**body):
            return self.client.post('/api/youtube/upload',headers=self.headers,json=body).status_code
        self.assertEqual(prepare('../test.mp4').status_code,400)
        data = dict(prepare('test.mp4').json(),kids=False,privacy='private',approved=False)
        self.assertEqual(upload(**data),400)
        publish.assert_not_called()
        data['approved'] = True
        self.assertEqual(upload(**data),200)
        self.assertEqual(upload(**data),409)
        data.update(prepare('test.mp4').json())
        self.video.write_bytes(b'changed')
        self.assertEqual(upload(**data),409)
        publish.assert_called_once()

    @patch('youtube_studio.publish',return_value={'id':'first'})
    @patch('youtube_studio.draft',return_value={'title':'New','description':'B','tags':['C']})
    def test_duplicate_confirmation(self,draft,publish):
        def post(action,**data):
            return self.client.post('/api/youtube/'+action,headers=self.headers,json=data).json()
        self.videos.return_value = [dict(id='old',title="Gokhan Turkmen - Sen Istanbul'sun (Karaoke)")]
        info = dict(file='test.mp4',artist='Gökhan Türkmen',song='Sen İstanbul’sun')
        data = dict(post('draft',**info),kids=False,privacy='public',approved=True)
        warning = post('upload',**data)
        self.assertEqual(warning['duplicates'][0]['files'],[])
        publish.assert_not_called()
        self.assertEqual(post('upload',**data,repeat=warning['repeat'])['id'],'first')
        self.video.rename(self.video.with_name('copy.mp4'))
        self.videos.return_value = [dict(id='first',title='Different title')]
        data.update(post('draft',file='copy.mp4',artist='Other',song='Song'))
        warning = post('upload',**data,repeat=warning['repeat'])
        self.assertEqual(warning['duplicates'][0]['files'],['copy.mp4'])
        publish.assert_called_once()
