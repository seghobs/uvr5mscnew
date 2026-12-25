import unittest
import httpx
from fastapi import HTTPException
from lyric_sources import catalog_web as web, providers


class CatalogWebTests(unittest.IsolatedAsyncioTestCase):
    def test_registry(self):
        self.assertEqual(set(providers.NAMES)-set(web.NAMES),
                         {'lyricstranslate','lrclib','lyricfind','genius','musixmatch'})
        self.assertEqual(len(web.NAMES),18)

    def test_original_and_stanzas(self):
        raw=b'<div id="sozBlock"><div class="left"><div class="text"><span>Heading</span>One<br>\nTwo<br><br>Three<script>bad()</script></div></div><div class="right"><div class="text">Translation</div></div></div>'
        self.assertEqual(web.parse('kurtcesarkisozu',raw),'One\nTwo\n\nThree')
        raw=b'<div class="col-md-6"><p>One<br>Two</p></div><div class="col-md-6"><p>Other<br>Text</p></div>'
        self.assertEqual(web.parse('turkuseli',raw),'One\nTwo')

    async def test_origin_rejected_before_network(self):
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: self.fail())) as client:
            for site in web.NAMES:
                for url in ('https://localhost/test','https://www.lyrics.com.tr.evil.invalid/test',
                            'https://api.lyrics.ovh/v1/%2e%2e/song','https://lyrics.az/a/b/c.html?url=test'):
                    with self.assertRaises(HTTPException):
                        await web.read(client,site,url)

    async def test_roundtrip(self):
        def handler(req):
            if req.url.path=='/arama':
                return httpx.Response(200,text='<a href="/ana/test-sarkisozu">Ana - Test</a>'
                    '<a href="/other/test-sarkisozu">Other - Test</a>'
                    '<a href="https://example.com/ana/test-sarkisozu">Ana - Test</a>')
            return httpx.Response(200,text='<div class="col-12 col-sm-12 col-md-12 col-lg-12"><div>A<br>B</div></div>')
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            rows,_=await web.search(c,'sarkisozum','Test','Ana',0,10)
            self.assertEqual(len(rows),1)
            self.assertEqual((await web.read(c,'sarkisozum',rows[0]['id']))[0],'A\nB')

    async def test_redirect_is_not_followed(self):
        def handler(req):
            self.assertEqual(req.url.host,'www.lyrics.com.tr')
            return httpx.Response(302,headers={'Location':'https://example.com/'})
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            with self.assertRaises(providers.ProviderError):
                await web.read(c,'lyricstr','https://www.lyrics.com.tr/test')
