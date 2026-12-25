"""Fixed-origin HTML catalogs. Search metadata first, read only the selected song."""
import re
import unicodedata
from urllib.parse import urljoin, quote, unquote
import httpx
from bs4 import BeautifulSoup
from fastapi import HTTPException

# Host, search path, parameter, result selector, allowed song path, original text.
SITES = {
    'naizust': ('naizust.com','/','s','h2.entry-title a[href]',
        r'/[\w-]+/','.entry-content > p'),
    'karaokelyrics': ('www.karaoke-lyrics.net','/search','q','.searchresrow_songs a[href]',
        r'/lyrics/[\w-]+/[\w-]+-\d+','.para_row .para_1lyrics_col1'),
    'lyricskid': ('www.lyricskid.com','/inc/search.php','qry','.lk-search-result strong a[href]',
        r'/lyrics/[\w-]+/[\w()-]+-lyrics\.html','.lk-lyrics-copy > div'),
    'songmeanings': ('songmeanings.com','/query/','query','.group-row-body .search-row-title',
        r'/songs/view/\d+/','.content > div'),
    'sarkisozum': ('www.sarkisozum.gen.tr','/arama','q','a[href$="-sarkisozu"]',
        r'/[^/]+/[^/]+-sarkisozu','.col-12.col-sm-12.col-md-12.col-lg-12 > div:not([class])'),
    'sarkisozleri': ('www.sarkisozleri.web.tr','/search.php','q','a[href$="-sarki-sozu.html"]',
        r'/[^/]+/[^/]+-sarki-sozu\.html','.lyrics-content p'),
    'lyricstr': ('www.lyrics.com.tr','/search-results','keyword','.cartDescv2 a[href]',
        r'/[\w-]+','div[class^="Lyrics-sc-"]'),
    'turkuseli': ('turkuseli.com','/turku-ara','q','.media-body a.text-body',
        r'/[\w-]+/[\w-]+-\d+','.col-md-6 p, .col-md-12 p'),
    'kurtcesarkisozu': ('kurtcesarkisozu.com','/','s','.detail a[href$=".html"]',
        r'/\d{4}/\d{2}/[\w-]+\.html','#sozBlock .left .text'),
    'turkudostlari': ('www.turkudostlari.net','/ara.asp','kelime','li.turkuadi a[href]',
        r'/soz\.asp\?turku=\d+','[itemprop="articleBody"]'),
    'nazlim': ('www.nazlim.net','/','s','h2.post-title a[href]',
        r'/sarki-sozu-sozleri/[\w-]+\.html','#the-post .entry-content > p'),
    'songlyrics': ('www.songlyrics.com','/search','q','.serp-compact-text > a',
        r'/[\w-]+/[\w-]+-lyrics/','#songLyricsDiv p.lyrics-verse'),
    'lyricsmode': ('www.lyricsmode.com','/search.php','search','.lm-list__cell-title a',
        r'/lyrics/[\w-]+/[\w-]+/[\w-]+\.html','#lyrics_text'),
    'tekstowo': ('www.tekstowo.pl','/szukaj','search-query','.flex-group a[href]',
        r'/[\w-]+/[\w-]+','#songText .inner-text'),
    'lyricsmania': ('www.lyricsmania.com','/search.php','k','a[href*="_lyrics_"]',
        r'/[\w-]+_lyrics_[\w-]+\.html','.lyrics-body'),
    'paroles': ('www.paroles.net','/search','search','a[href*="/paroles-"]',
        r'/[\w-]+/paroles-[\w-]+','.lyrics > div'),
    'lyricsaz': ('lyrics.az','/search','q','.hits a[href$=".html"]',
        r'/[\w-]+/[\w-]+/[\w-]+\.html','#lyrics'),
}
OVH = 'https://api.lyrics.ovh'
NAMES = (*SITES, 'lyricsovh')


def normal(value):
    return ''.join(c for c in unicodedata.normalize('NFKD',value.casefold().replace('ı','i')) if c.isalnum())


def valid(source,url):
    if source=='lyricsovh':
        return bool(re.fullmatch(re.escape(OVH)+r'/v1/[^/?#]+/[^/?#]+',url)) and all(
            not re.search(r'[/\\\x00-\x1f]',unquote(s)) and unquote(s) not in ('.','..') for s in url.split('/')[-2:])
    host,_,_,_,pattern,_=SITES[source]
    origin='https://'+host
    return (url.startswith(origin+'/') and not re.search(r'[%\\#\s\x00-\x1f]',url)
            and re.fullmatch(pattern,url[len(origin):]) is not None)


async def fetch(client,url,params=None):
    from .providers import ProviderError
    try:
        async with client.stream('GET',url,params=params,timeout=8,follow_redirects=False) as response:
            code=response.status_code
            if code!=200:
                kind={403:'access_denied',404:'not_found',429:'rate_limited'}.get(code,'upstream_error')
                raise ProviderError(kind,f'Kaynak yanıt vermedi (HTTP {code}).')
            data=bytearray()
            async for chunk in response.aiter_bytes():
                data.extend(chunk)
                if len(data)>3_000_000:
                    raise ProviderError('invalid_response','Kaynak yanıtı çok büyük.')
            return bytes(data)
    except httpx.HTTPError:
        raise ProviderError('upstream_error','Kaynak bağlantısı kurulamadı.') from None


def label(node):
    return ' '.join(node.get_text(' ',strip=True).split()) if node else ''


def credits(source,a,artist):
    text=label(a)
    if source=='songmeanings':
        return label(a.parent.select_one('.search-row-artist-link')),text
    if source=='lyricskid':
        title,_,performer=text.partition(' Lyrics - ')
        return performer,title
    if source=='songlyrics':
        return label(a.parent.select_one('.serp-compact-artist')),text
    if source=='lyricsmode':
        return label(a.parent.parent.select_one('.lm-list__cell-subtitle')),text
    if source=='lyricsaz':
        return label(a.select_one('small')),label(a.select_one('b')).rstrip(' *')
    if source=='paroles':
        fields=a.select('p')
        return (label(fields[1]),label(fields[0])) if len(fields)==2 else ('','')
    if source=='turkudostlari':
        return label(a.parent.find_next_sibling('li')),text
    if source=='nazlim':
        text=re.sub(r'\s+Şarkı Söz(?:ü|leri)$','',text,flags=re.I)
        if artist and normal(text).startswith(normal(artist)):
            return artist,text[len(artist):].strip(' -')
        return '',text
    if source=='kurtcesarkisozu':
        text=re.sub(r'\s+(?:Kürtçe )?Sözleri$','',text,flags=re.I)
    parts=re.split(r'\s+[-–—]\s+',text,maxsplit=1)
    if len(parts)!=2:
        return '',''
    return tuple(reversed(parts)) if source=='lyricsmania' else tuple(parts)


async def search(client,source,q,artist,page,limit):
    from .providers import item
    import json
    meta={'page':page,'has_next':False}
    if page or not (q or artist):
        return [],meta
    term=q or artist
    candidates=[]
    if source=='lyricsovh':
        data=json.loads(await fetch(client,OVH+'/suggest/'+quote(' '.join(filter(None,(artist,q))),safe='')))
        for track in data.get('data',[]):
            performer,title=track['artist']['name'],track['title']
            candidates.append((performer,title,OVH+'/v1/'+quote(performer,safe='')+'/'+quote(title,safe='')))
    else:
        host,path,param,selector,_,_=SITES[source]
        base='https://'+host
        params={param:term}
        if source=='turkudostlari':
            params['kriter']='1'
        if source=='songmeanings':
            params['type']='songtitles'
        raw=await fetch(client,base+path,params)
        soup=BeautifulSoup(raw,'html.parser')
        for a in soup.select(selector):
            url=urljoin(base+'/',a.get('href',''))
            if valid(source,url):
                performer,title=credits(source,a,artist)
                candidates.append((performer,title,url))
    songs={}
    for performer,title,url in candidates:
        if not title or not valid(source,url):
            continue
        if artist and normal(artist) not in normal(performer or title):
            continue
        if q and normal(q) not in normal(title) and normal(q) not in normal(performer+' '+title):
            continue
        songs[url]=item(source,url,title,performer,url)
    return sorted(songs.values(),key=lambda x:normal(x['title'])!=normal(q))[:limit],meta


def parse(source,raw):
    import json
    if source=='lyricsovh':
        value=json.loads(raw).get('lyrics') or ''
        return re.sub(r'^Paroles de la chanson .*? par .*?\r?\n','',value).strip()
    raw=re.sub(rb'(<br\s*/?>)[ \t]*\r?\n[ \t]*',rb'\1',raw,flags=re.I)
    soup=BeautifulSoup(raw,'html.parser')
    blocks=[]
    for node in soup.select(SITES[source][-1]):
        if source in ('nazlim','sarkisozum','turkuseli','paroles','naizust','songmeanings') and not node.find('br'):
            continue
        if source=='songmeanings' and not node.find('br',recursive=False):
            continue
        if source=='turkuseli' and node.find('p'):
            continue
        for child in node.select('script,style,iframe,ins,button,noscript,svg'):
            child.decompose()
        if source=='kurtcesarkisozu':
            head=node.select_one(':scope > span:first-child')
            if head:
                head.decompose()
        for br in node.select('br'):
            br.replace_with('\n')
        for div in node.select('div,p'):
            div.insert_after('\n')
        text=node.get_text().replace('\r','')
        lines=[line.strip() for line in text.splitlines()]
        text=re.sub(r'\n{3,}','\n\n','\n'.join(lines)).strip()
        if text:
            blocks.append(text)
            if source in ('turkuseli','sarkisozum','tekstowo','kurtcesarkisozu','songmeanings'):
                break
    return '\n\n'.join(blocks)


async def read(client,source,url):
    from .providers import ProviderError
    if not valid(source,url):
        raise HTTPException(422,'Geçersiz şarkı adresi.')
    value=parse(source,await fetch(client,url))
    if not value or len(value)>100000:
        raise ProviderError('not_found','Bu sayfada okunabilir söz bulunamadı.')
    return value,{'source_url':url,'completeness':'unknown'}
