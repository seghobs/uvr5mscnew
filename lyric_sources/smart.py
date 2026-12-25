"""Smart Lyrics Pro: one shared recognition pass; only the winner goes to CTC."""
import asyncio
import re
import unicodedata
from collections import Counter
from uuid import uuid4

from . import providers
from .api import provider_request


def key(text):
    return ''.join(c for c in unicodedata.normalize('NFKD',text.casefold().replace('ı','i')) if c.isalnum())


def tokens(line):
    return [k for k in map(key,line.split()) if k]


def clean(text):
    rows=[]
    for raw in text.splitlines():
        line=re.sub(r'^\s*(?:\[[^\]]{1,80}\]\s*)+','',raw).strip()
        line=re.sub(r'\s+(?:x\d+|\(\d+x\))$','',line,flags=re.I)
        if not line or re.fullmatch(r'(?:nakarat|chorus|verse|bridge|intro|outro|solo|instrumental|enstrümantal)\s*\d*[:.…]*',line,re.I):
            continue
        if re.search(r'https?://|www\.|^\s*(?:söz|müzik|aranje|lyrics by)\s*:',line,re.I):
            continue
        if tokens(line):
            rows.append(line)
    return rows


async def collect(title,artist,progress):
    from fastapi import HTTPException
    async with provider_request() as req:
        groups=(await providers.search_all(req,title,artist,0,10,'TR'))['sources']
        progress(.09,'Kaynaklardaki şarkı sürümleri karşılaştırılıyor…')
        candidates=[]
        for name,g in groups.items():
            choices=[]
            for row in g['results']:
                t,a=key(row['title'] or ''),key(row['artist'] or '')
                if row.get('instrumental') or row.get('lyrics_access')=='authorization_required':
                    continue
                if t not in (key(title),key(artist+title)) and not t.startswith(key(title)) :
                    continue
                if artist and a and key(artist) not in a and a not in key(artist):
                    continue
                choices.append((t!=key(title),a!=key(artist),row['id']))
            if choices:
                candidates.append((name,min(choices)[2]))
        async def read(name,identifier):
            try:
                response=await asyncio.wait_for(providers.provider_lyrics(req,name,identifier,'text','TR'),14)
                lines=clean(response.get('lyrics') or '')
                if 1<=len(lines)<=500 and sum(map(len,lines))<=100000 and max(map(len,lines))<=1000:
                    return name,lines
            except (asyncio.TimeoutError,HTTPException,ValueError,KeyError,TypeError):
                pass
            return None
        results=await asyncio.gather(*(read(*c) for c in candidates))
        return [r for r in results if r],len(groups),[k for k,v in groups.items() if v['status']!='ok']


def recognize(model,path,language,progress,partner=None,regions=None):
    from karaoke_interludes import music_evidence
    music=[]; voice=[]
    if partner:
        try:
            music,voice,_=music_evidence(path,partner)
            if regions is not None:
                regions.extend(voice)
        except (OSError,RuntimeError,ValueError):
            pass
    stream,info=model.transcribe(str(path),language=language if language in ('tr','en','ru','az') else None,
        word_timestamps=True,condition_on_previous_text=False,beam_size=3)
    heard=[]
    for segment in stream:
        progress(.17+.18*min(1,segment.end/max(info.duration,.1)),'Vokal bir kez çözümleniyor…')
        if key(segment.text).startswith(('altyazimk','subtitlesby','izlediginizicintesekkur')):
            continue
        for word in segment.words or []:
            token=key(word.word)
            backed=any(a<word.end+.1 and b>word.start-.1 for a,b in voice)
            if token and word.end>word.start and (backed or not any(a<=(word.start+word.end)/2<=b for a,b in music)):
                heard.append((token,word.start,word.end,word.probability))
    return heard


def pairs(source,heard):
    """Longest ordered exact match with backtracking, including repeated phrases."""
    from bisect import bisect_left
    positions={}
    for j,word in enumerate(heard):
        positions.setdefault(word,[]).append(j)
    ends=[]; paths=[]
    for i,word in enumerate(source):
        for j in reversed(positions.get(word,())):
            k=bisect_left(ends,j)
            if k<len(ends) and ends[k]==j:
                continue
            node=(i,j,paths[k-1] if k else None)
            if k==len(ends):
                ends.append(j);paths.append(node)
            else:
                ends[k]=j;paths[k]=node
    result={}
    node=paths[-1] if paths else None
    while node:
        i,j,node=node
        result[i]=j
    return result


def rank(candidates,heard):
    voice=[w[0] for w in heard]
    if not 4<=len(voice)<=5000:
        raise ValueError('Vokalden yeterli güvenilir kelime alınamadı veya kayıt çok uzun.')
    ranked=[]
    for name,lines in candidates:
        parts=[tokens(line) for line in lines]
        words=[t for line in parts for t in line]
        if not 4<=len(words)<=5000:
            continue
        mapping=pairs(words,voice)
        hits=len(mapping)
        # F2 gives vocal coverage priority over brevity. ASR frequently
        # skips held words, so a short, partial lyric can otherwise win.
        score=500*hits/(len(words)+4*len(voice))
        offset=0; weak=0
        for line in parts:
            weak+=sum(i in mapping for i in range(offset,offset+len(line)))<len(line)*.5
            offset+=len(line)
        ranked.append((dict(source=name,score=round(score,1),matched=hits,words=len(words),
                            weak=weak,lines=len(lines),missing=len(voice)-hits),lines,mapping))
    ranked.sort(key=lambda r:(r[0]['score'],r[0]['matched']),reverse=True)
    if not ranked or ranked[0][0]['score']<32 or ranked[0][0]['matched']<min(8,len(voice)):
        raise ValueError('Vokal ve sözler yeterince eşleşmedi. Sanatçı, şarkı adı ve dili kontrol edin.')
    return ranked


def terminal_cut(lines,heard,regions):
    """Bound a partial final chorus only with repeated timing and vocal-end evidence."""
    if not regions or not heard:
        return 0
    last=max(b for _,b in regions)
    if not -.5<=last-heard[-1][2]<=3:
        return 0
    parts=[tokens(line) for line in lines]
    for width in range(2,min(len(lines)//3,12)+1):
        chorus=parts[-width:]
        if parts[-3*width:]!=chorus*3:
            continue
        for i,line in enumerate(chorus[:-1]):
            for anchor in line:
                if len(anchor)<4 or sum(anchor in row for row in chorus)!=1:
                    continue
                hits=[s for t,s,e,p in heard if t==anchor and p>=.65]
                if len(hits)<3 or not 0<last-hits[-1]<7:
                    continue
                period=hits[-2]-hits[-3]
                if period<8 or abs(hits[-1]-hits[-2]-period)>period*.12:
                    continue
                later={t for row in chorus[i+1:] for t in row}-set(line)
                following=[s for t,s,e,p in heard if t in later and hits[-2]<s<hits[-1] and p>=.7]
                if (following and min(following)-hits[-2]>last-hits[-1]+.2
                    and not any(t in later and s>hits[-1] for t,s,e,p in heard)):
                    return width-i-1
    return 0


def select(candidates,heard,regions=None):
    ranked=rank(candidates,heard)
    top,lines,mapping=ranked[0]
    cut=terminal_cut(lines,heard,regions)
    if cut:
        lines=lines[:-cut]
    # Only fill an entire missing interval between adjacent, verified row edges.
    # Never synthesize lyrics from ASR or append a guessed chorus.
    voice=[w[0] for w in heard]
    available={}
    for name,rows in candidates:
        for row in rows:
            phrase=tuple(tokens(row))
            if phrase:
                available.setdefault(phrase,(row,name))
    selected=[]; added=[]; offset=0
    for i,line in enumerate(lines):
        if i and offset-1 in mapping and offset in mapping:
            start,end=mapping[offset-1]+1,mapping[offset]
            if 3<=end-start<=60 and all(w[3]>=.55 for w in heard[start:end]):
                paths={start:[]}
                for a in range(start,end):
                    if a not in paths:
                        continue
                    for b in range(a+3,end+1):
                        hit=available.get(tuple(voice[a:b]))
                        if hit and heard[b-1][2]-heard[a][1]<18:
                            paths[b]=paths[a]+[hit]
                for text,name in paths.get(end,[]):
                    added.append({'line':len(selected)+1,'source':name})
                    selected.append(text)
        selected.append(line)
        offset+=len(tokens(line))
    if len(selected)>500:
        raise ValueError('Sözler 500 satır sınırını aşıyor.')
    rows=[dict(id=str(uuid4()),text=text,start=0.,end=0.,words=[],locked=False) for text in selected]
    return rows,dict(ranking=[r[0] for r in ranked],selected=top['source'],added=added,heard=len(heard),terminal_cut=cut)


def infer_language(candidates):
    from karaoke_alignment_models import resolve_language
    votes=[]
    for _,lines in candidates:
        text=' '.join(lines)
        russian=len(re.findall(r'[А-Яа-яЁё]',text))
        if russian>sum(c.isalpha() for c in text)/2:
            votes.append('ru')
        else:
            votes.append(resolve_language('auto',[{'text':line} for line in lines]))
    return Counter(votes).most_common(1)[0][0]


def choose(path,partner,title,artist,language,loader,release,progress):
    progress(.01,'Smart Lyrics Pro · Söz kaynakları taranıyor…')
    candidates,count,errors=asyncio.run(collect(title,artist,progress))
    if not candidates:
        raise ValueError('Okunabilir söz bulunamadı. Şarkı adını kontrol edin veya elle söz ekleyin.')
    # A standalone title is sometimes included as a heading. Require the
    # following line to be the actual opener on two independent sites.
    starts=Counter(key(lines[0]) for _,lines in candidates)
    candidates=[(name,lines[1:] if len(lines)>1 and key(lines[0])==key(title)
                 and starts[key(lines[1])]>=2 and key(lines[1])!=key(title) else lines)
                for name,lines in candidates]
    if language=='auto':
        language=infer_language(candidates)
    progress(.16,'Vokal modeli hazırlanıyor…')
    try:
        regions=[]
        heard=recognize(loader('large-v3'),path,language,progress,partner,regions)
    finally:
        release()
    rows,report=select(candidates,heard,regions)
    report.update(scanned=count,errors=errors,language=language)
    progress(.36,'En iyi eşleşme seçildi · Kelimeler ve tekrarlar doğrulanıyor…')
    return rows,report,language
