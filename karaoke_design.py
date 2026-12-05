"""Shared artwork for preview and final karaoke composition."""
from pathlib import Path
import os
import uuid
import math
import re

KARAOKE_FONTS = Path(__file__).resolve().parent / 'frontend/public/karaoke-fonts'
LYRIC_FONT = KARAOKE_FONTS / 'Manrope-ExtraBold.ttf'


def cover_title_events(header, width, duration, theme):
    from PIL import ImageFont
    from karaoke_timing import ass_time,escape_ass
    heading, _, note = header.partition(' • ')
    artist, separator, song = heading.partition(' - ')
    main = song if separator else heading
    detail = ' · '.join(filter(None, (artist if separator else '', note)))
    accent = {'gold':'5BBBF3','neon':'EAD05B','cyberpunk':'F169DC','emerald':'ACDA57'}.get(theme,'5BBBF3')
    width_limit = width-250
    size = 65 if width == 1080 else 76
    if detail:
        detail = detail.upper()
    event = f'Dialogue: 0,0:00:00.00,{ass_time(duration)},Title,,0,0,0,,'
    output = [f'{event}{{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H{accent}&'
              f'\\clip(90,61,100,61)\\t(0,420,0.55,\\clip(90,61,100,149))\\p1}}'
              'm 92 61 l 98 61 98 149 92 149']
    for label,font,face,point,y,color,delay,reveal,rise in (
            (main,KARAOKE_FONTS/'DMSerifDisplay-Regular.ttf','DM Serif Display',size,76 if detail else 66,
             'F6F3EF',140,920,25),
            (detail,LYRIC_FONT,'Manrope ExtraBold',23,44,accent,85,570,11)):
        if not label:
            continue
        length = ImageFont.truetype(str(font),point).getlength(label)
        scale = min(1,width_limit/max(1,length))*100
        right=117+math.ceil(min(width_limit,length))+10
        output.append(f'{event}{{\\an7\\move(117,{y+rise},117,{y},{delay},{reveal})'
                      f'\\fn{face}\\fs{point}\\b0\\q2\\fscx{scale:.3f}\\bord0\\shad0\\1c&H{color}&'
                      f'\\alpha&HFF&\\t({delay},{delay+220},\\alpha&H00&)'
                      f'\\clip(116,34,116,172)\\t({delay},{reveal},0.65,\\clip(116,34,{right},172))}}'
                      f'{escape_ass(label)}')
    return output


def lyric_width(width, upcoming=False):
    side = 68 if width == 1080 else 94
    if upcoming:
        left,right=upcoming_text_bounds(width)
        return right-left
    return width - 2 * (side + 38)


def upcoming_text_bounds(width):
    side,split=(68,176) if width==1080 else (94,214)
    return side+32+split+18,width-side-52


def upcoming_tags(text, width, font_size):
    from PIL import ImageFont
    font_path=LYRIC_FONT
    try:
        font=ImageFont.truetype(str(font_path),font_size)
    except OSError:
        font=ImageFont.load_default(size=font_size)
    length=font.getlength(text)
    scale=min(1,lyric_width(width,upcoming=True)/max(1,length))
    top,bottom=upcoming_card_bounds(width==1080)
    center=(top+bottom)/2+4
    x=sum(upcoming_text_bounds(width))//2
    return (f'{{\\an5\\move({x},{center-8:.1f},{x},{center:.1f},0,200)'
            f'\\q2\\fscx{scale*100:.3f}\\fad(150,80)}}')


def upcoming_card_bounds(vertical):
    return (777,852) if vertical else (330,409)


def prepare_word_geometry(segments, width, height, baseline, font_size):
    """Measure the actual libass glyphs, not a different font engine's widths."""
    import hashlib,json,subprocess,tempfile,shutil
    import numpy as np
    from PIL import Image,ImageFont
    from karaoke_timing import ass_time,escape_ass
    root=Path(__file__).resolve().parent;cache=root/'cache'/'ass_word_geometry';cache.mkdir(parents=True,exist_ok=True)
    font_path=LYRIC_FONT
    if not font_path.is_file():return [None for _ in segments]
    font=ImageFont.truetype(str(font_path),font_size);metric=font_size/sum(font.getmetrics())
    records=[];pending={}
    for row in segments:
        words=[w['word'] for w in row.get('words') or [{'word':row['text']}]]
        identity=json.dumps(['libass-manrope-v1',words,width,height,baseline,font_size,font_path.stat().st_mtime_ns],ensure_ascii=False)
        key=hashlib.sha256(identity.encode('utf-8')).hexdigest();path=cache/(key+'.json')
        if path.is_file():records.append(json.loads(path.read_text(encoding='utf-8')));continue
        records.append(key);pending[key]=words
    if pending:
        executable=root/'tools/setup-runtime/ffmpeg/bin/ffmpeg.exe'
        ffmpeg=str(executable) if executable.is_file() else shutil.which('ffmpeg')
        if not ffmpeg:raise ValueError('Yazı konumunu ölçmek için FFmpeg bulunamadı.')
        with tempfile.TemporaryDirectory(dir=cache) as temporary:
            folder=Path(temporary)
            header=['[Script Info]','ScriptType: v4.00+',f'PlayResX: {width}',f'PlayResY: {height}','[V4+ Styles]',
                    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
                    f'Style: Active,Manrope ExtraBold,{font_size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,1,0,2,120,120,0,1',
                    '[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
            colors=[]
            for i,(key,words) in enumerate(pending.items()):
                if len(words)>2197:raise ValueError('Bir söz satırı çok uzun; daha kısa satırlara bölün.')
                scale=min(1,lyric_width(width)/max(1,font.getlength(' '.join(words))*metric))
                palette=[(64+j%13*14,65+j//13%13*14,66+j//169*14) for j in range(len(words))]
                label=' '.join(f'{{\\1c&H{b:02X}{g:02X}{r:02X}&}}{escape_ass(word)}' for word,(r,g,b) in zip(words,palette))
                header.append(f'Dialogue: 0,{ass_time(i)},{ass_time(i+1)},Active,,0,0,0,,{{\\an2\\pos({width/2:.3f},{baseline})\\fscx{scale*100:.4f}\\q2\\bord1\\shad0}}{label}')
                colors.append((key,palette,scale))
            (folder/'layout.ass').write_text('\n'.join(header),encoding='utf-8')
            subprocess.run([ffmpeg,'-y','-v','error','-f','lavfi','-i',f'color=black:s={width}x{height}:r=1:d={len(colors)}',
                            '-vf','format=rgb24,subtitles=layout.ass:fontsdir=../../../frontend/public/karaoke-fonts','-frames:v',str(len(colors)),'-threads','1','glyph-%03d.png'],cwd=folder,check=True,capture_output=True)
            for i,(key,palette,scale) in enumerate(colors):
                origin_y=max(0,baseline-font_size*2)
                pixels=np.asarray(Image.open(folder/f'glyph-{i+1:03d}.png').convert('RGB').crop((0,origin_y,width,min(height,baseline+font_size*2)))).astype('int16')
                bounds=[];top=height;bottom=0
                for color in palette:
                    reference=np.rint(16+np.array(color)*219/255).astype('int16')
                    mask=np.all(np.abs(pixels-reference)<=1,axis=2);yy,xx=np.where(mask)
                    if not len(xx):raise ValueError('Bir kelimenin video yazı konumu ölçülemedi; satırı kısaltın.')
                    bounds.append([int(xx.min()),int(xx.max())]);top=min(top,int(yy.min())+origin_y);bottom=max(bottom,int(yy.max())+origin_y)
                boxes=[[max(0,a-2,math.ceil((bounds[j-1][1]+a)/2) if j else 0),
                        min(width,b+3,math.floor((b+bounds[j+1][0])/2) if j+1<len(bounds) else width)] for j,(a,b) in enumerate(bounds)]
                value={'boxes':boxes,'ink_top':top-2,'ink_bottom':bottom+3,'scale':scale}
                pending[key]=value
                target=cache/(key+'.json');temp=target.with_name(target.stem+uuid.uuid4().hex+'.tmp');temp.write_text(json.dumps(value),encoding='utf-8');os.replace(temp,target)
    return [pending[item] if isinstance(item,str) else item for item in records]


def row_gradient_layers(events, baseline, font_size, width, height, motion, theme, geometry=None):
    """Intersect the timed horizontal sweep with a gradient owned by ONE row.

    Screen-space clips follow the same translation/scale as their glyphs.
    Separate row layers prevent a transitioning neighbour sharing its gradient.
    """
    palettes={'gold':((201,119,0),(255,246,163)), 'neon':((0,141,185),(183,251,255)),
              'cyberpunk':((147,26,152),(255,193,242)), 'emerald':((0,128,75),(180,255,211))}
    def seconds(value):
        h,m,s=value.split(':');return int(h)*3600+int(m)*60+float(s)
    result=[]
    for event in events:
        fields=event.split(',',9)
        if fields[0]!='Dialogue: 2':result.append(event);continue
        at,until=seconds(fields[1]),seconds(fields[2]);body=fields[9]
        rectangles=re.findall(r'\\clip\(([^)]+)\)',body)
        if not rectangles:result.append(event);continue
        initial=tuple(map(float,rectangles[0].split(',')))
        targets=[(int(b),tuple(map(float,rect.split(',')))) for a,b,rect in
                 re.findall(r'\\t\((\d+),(\d+),\\clip\(([^)]+)\)\)',body)]
        curve=[(0,initial)]+targets
        def rect_at(delta):
            for (a,first),(b,last) in zip(curve,curve[1:]):
                if delta<=b:
                    p=max(0,min(1,(delta-a)/max(1,b-a)))
                    return tuple(x+(y-x)*p for x,y in zip(first,last))
            return curve[-1][1]
        body=re.sub(r'\\t\(\d+,\d+,\\clip\([^)]+\)\)','',body)
        body=re.sub(r'\\clip\([^)]+\)','',body)
        body=re.sub(r'\\t\(\d+,\d+,\\1c&H[0-9A-F]+&\)','',body)
        body=re.sub(r'\\1c&H[0-9A-F]+&','',body)
        duration=max(1,round((until-at)*1000))
        keys={0,duration,*[t for t,_ in curve if 0<t<duration]}
        if motion:
            for absolute in (motion['leave'],motion['leave']+.48,motion['shrink'],motion['shrink']+.48):
                offset=round((absolute-at)*1000)
                if 0<offset<duration:keys.add(offset)
            for absolute in [motion['leave']+j*.04 for j in range(25)]:
                offset=round((absolute-at)*1000)
                if 0<offset<duration:keys.add(offset)
        keys=sorted(keys);dark,light=palettes.get(theme,palettes['gold'])
        for band in range(16):
            y0=geometry['ink_top'] if geometry else baseline-font_size
            y1=geometry['ink_bottom'] if geometry else baseline
            top=y0+band*(y1-y0)/16;bottom=y0+(band+1)*(y1-y0)/16
            amount=1-(band+.5)/16;r,g,b=[round(a+(z-a)*amount) for a,z in zip(dark,light)]
            def clip(delta):
                left,_,right,_=rect_at(delta);t=at+delta/1000
                offset=0;scale=1
                if motion:
                    offset=(88 if height>width else 66)*max(0,min(1,(t-motion['leave'])/.48))
                    scale=1-.35*max(0,min(1,(t-motion['shrink'])/.48))
                left=width/2+(left-width/2)*scale;right=width/2+(right-width/2)*scale
                return f'\\clip({left:.2f},{baseline+(top-baseline)*scale+offset:.2f},{right:.2f},{baseline+(bottom-baseline)*scale+offset:.2f})'
            tags=f'\\1c&H{b:02X}{g:02X}{r:02X}&'+clip(0)
            tags+=''.join(f'\\t({a},{b},{clip(b)})' for a,b in zip(keys,keys[1:]))
            result.append(','.join(fields[:9])+','+body.replace('}',tags+'}',1))
    return result


def progress_events(duration, width, theme='gold'):
    """Continuous media-time fill; countdown uses the same full audio duration."""
    from karaoke_timing import ass_time
    if not math.isfinite(duration) or duration <= 0:
        return []
    color={'gold':'5BBBF3','neon':'EAD05B','cyberpunk':'F169DC','emerald':'ACDA57'}.get(theme,'5BBBF3')
    left,right,y=110,width-258,205
    end=ass_time(duration)
    drawing=f'm {left} {y-3} l {right} {y-3} {right} {y+3} {left} {y+3}'
    events=[f'Dialogue: 2,0:00:00.00,{end},Active,,0,0,0,,{{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H{color}&\\clip({left},0,{left},220)\\t(0,{round(duration*1000)},\\clip({left},0,{right},220))\\p1}}{drawing}']
    for remaining in range(math.ceil(duration),0,-1):
        second=max(0,duration-remaining)
        label=f'{remaining//60:02d}:{remaining%60:02d} KALDI'
        events.append(f'Dialogue: 2,{ass_time(second)},{ass_time(duration-remaining+1)},Active,,0,0,0,,{{\\an4\\pos({right+24},{y})\\fnSegoe UI\\fs20\\b0\\bord0\\shad0\\1c&HCDC8C4&}}{label}')
    return events


ROW_ENTRY_LEAD = .85


def row_motion(segment, last=False, next_start=float('inf'), previous_end=0):
    from karaoke_timing import is_music_label
    start,end=segment['start'],segment['end']
    enter=min(start,max(previous_end+.18 if previous_end else 0,start-ROW_ENTRY_LEAD))
    settled=max(enter,start-.37)
    next_enter=min(next_start,max(end+.18,next_start-ROW_ENTRY_LEAD))
    end_display=min(next_enter,end+(0 if is_music_label(segment['text']) else 2 if last else .48))
    leave=min(end,end_display)
    fade=max(leave,end_display-.36)
    return dict(enter=enter,settled=settled,leave=leave,shrink=leave,fade=fade,end=end_display)


def phrase_meter_event(start, end, width, height, color):
    """Fill the stage rail over the exact duration of the sung phrase."""
    from karaoke_timing import ass_time
    left = 116 if height > width else 180
    right = width-left
    y = 1150 if height > width else 674
    return (f'Dialogue: 3,{ass_time(start)},{ass_time(end)},Active,,0,0,0,,'
            f'{{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H{color}&'
            f'\\clip({left},{y},{left},{y+4})\\t(0,{round((end-start)*1000)},'
            f'\\clip({left},{y},{right},{y+4}))\\p1}}'
            f'm {left} {y} l {right} {y} {right} {y+4} {left} {y+4}')


def lead_cue_events(show_start, spoken_start, width, baseline, theme):
    """A visible three-second preparation clock, independent of lyric fill."""
    from karaoke_timing import ass_time
    start=max(show_start,spoken_start-3);end=spoken_start-ROW_ENTRY_LEAD
    if end<=start:return []
    color={'gold':'00C8FF','neon':'FFE606','cyberpunk':'E040FF','emerald':'70EA20'}.get(theme,'00C8FF')
    left,top=width//2-166,baseline+86
    duration=round((end-start)*1000)
    frame=f'Dialogue: 3,{ass_time(start)},{ass_time(end)},Active,,0,0,0,,'
    outline='m 20 0 l 312 0 b 323 0 332 9 332 20 l 332 88 b 332 99 323 108 312 108 l 20 108 b 9 108 0 99 0 88 l 0 20 b 0 9 9 0 20 0'
    events=[f'{frame}{{\\an7\\move({left},{top+12},{left},{top},0,180)\\fad(140,120)'
            f'\\bord1\\shad0\\1c&H221A17&\\3c&H{color}&\\p1}}{outline}',
            f'{frame}{{\\an4\\move({left+96},{top+47},{left+96},{top+35},0,180)'
            '\\fad(140,120)\\fs23\\bord0\\shad0\\1c&HF3EEE8&}VOKAL GİRİŞİ']
    track_left,track_right,y=left+96,left+302,top+70
    initial=round(track_left+(track_right-track_left)*(start-spoken_start+3)/3)
    final=round(track_left+(track_right-track_left)*(1-ROW_ENTRY_LEAD/3))
    drawing=' '.join(f'm {x} {y} l {x+62} {y} {x+62} {y+5} {x} {y+5}' for x in (track_left,track_left+72,track_left+144))
    bar=f'\\an7\\pos(0,0)\\bord0\\shad0\\fad(140,120)\\1c&H{color}&'
    events.append(f'{frame}{{{bar}\\alpha&HA0&\\p1}}{drawing}')
    events.append(f'{frame}{{{bar}\\clip({track_left},{y},{initial},{y+6})'
                  f'\\t(0,{duration},\\clip({track_left},{y},{final},{y+6}))\\p1}}{drawing}')
    for remaining in (3,2,1):
        a=max(start,spoken_start-remaining);b=min(end,spoken_start-remaining+1)
        if b<=a:
            continue
        events.append(f'Dialogue: 4,{ass_time(a)},{ass_time(b)},Active,,0,0,0,,'
                      f'{{\\an5\\move({left+48},{top+63},{left+48},{top+54},0,160)'
                      f'\\fad(70,80)\\fs59\\bord0\\shad0\\1c&H{color}&'
                      f'\\fscx112\\fscy112\\t(0,180,\\fscx100\\fscy100)}}{remaining:02d}')
    return events


def soft_word_events(segment, display_end, width, height, baseline, font_size, theme, motion=None, geometry=None):
    """Horizontal feathered sweep on measured media times, with a white base."""
    from PIL import ImageFont
    from karaoke_timing import ass_time,escape_ass
    font_path=LYRIC_FONT
    if not font_path.is_file():return None
    font=ImageFont.truetype(str(font_path),font_size)
    words=segment.get('words') or [{'word':segment['text'],'start':segment['start'],'end':segment['end'],'timing_source':'estimated'}]
    pieces=[w['word']+(' ' if i<len(words)-1 else '') for i,w in enumerate(words)]
    # libass normalizes font size to ascent + descent, whereas Pillow uses em.
    metric_scale=font_size/sum(font.getmetrics())
    lengths=[font.getlength(p)*metric_scale for p in pieces];total=sum(lengths)
    scale=geometry['scale'] if geometry else min(1,lyric_width(width)/max(total,1));x=(width-total*scale)/2
    color={'gold':'00C8FF','neon':'FFE606','cyberpunk':'E040FF','emerald':'70EA20'}.get(theme,'00C8FF')
    settled={'gold':'0098FF','neon':'E6B800','cyberpunk':'BD00D8','emerald':'50BB00'}.get(theme,'0098FF')
    if motion:display_end=motion['end']
    events=[];row_start=ass_time(segment['start']);row_end=ass_time(display_end)
    pos=f'\\an2\\pos({width/2:.3f},{baseline})\\fscx{scale*100:.4f}\\q2\\bord1\\shad0'
    label=escape_ass(''.join(pieces))
    # All layers draw ONE centered line. Glyph spacing is owned by libass,
    # never by a separately positioned dialogue for each individual word.
    events.append(f'Dialogue: 1,{row_start},{row_end},Active,,0,0,0,,{{{pos}\\1c&HE9E2DC&}}{label}')
    from karaoke_syllable_timing import syllable_pieces
    units=[]
    for index,(word,piece,length) in enumerate(zip(words,pieces,lengths)):
        if geometry:x=geometry['boxes'][index][0]
        right=x+font.getlength(word['word'])*metric_scale*scale
        if geometry:right=geometry['boxes'][index][1]
        parts=syllable_pieces(word)
        if parts:
            prefix='';text_width=max(font.getlength(word['word']),1e-9)
            for part in parts:
                left=x+(right-x)*font.getlength(prefix)/text_width
                prefix+=part['text']
                edge=x+(right-x)*font.getlength(prefix)/text_width
                units.append(({**word,'word':part['text'],'start':part['start'],'end':part['end']},left,edge))
        else:units.append((word,x,right))
        x+=length*scale
    for word,x,right in units:
        start,end=word['start'],word['end']
        if start>=display_end:
            continue
        if end>start and word.get('timing_source')!='estimated':
            duration=max(1,round((end-start)*1000));half=max(1,round(duration/2))
            feather=min(48,(right-x)*.35);middle=(x+right)/2
            intervals=[(x,middle-feather/2,0)]
            # The feather expands through the word and contracts to zero at
            # completion, so the last letters never jump to a solid color.
            for band in range(16):
                alpha=(band+.5)/16
                alpha=alpha*alpha*(3-2*alpha)
                intervals.append((middle-feather/2+band*feather/16,middle-feather/2+(band+1)*feather/16,round(255*alpha)))
            for band,(left_mid,right_mid,alpha) in enumerate(intervals):
                left_end=x if band==0 else right
                initial=f'\\clip({round(x)},0,{round(x)},{height})'
                midway=f'\\clip({round(left_mid)},0,{round(right_mid)},{height})'
                final=f'\\clip({round(left_end)},0,{round(right)},{height})'
                events.append(f'Dialogue: 2,{ass_time(start)},{ass_time(min(end,display_end))},Active,,0,0,0,,{{{pos}\\1c&H{color}&\\t(0,{duration},\\1c&H{settled}&)\\alpha&H{alpha:02X}&{initial}\\t(0,{half},{midway})\\t({half},{duration},{final})}}{label}')
            if display_end>end:
                events.append(f'Dialogue: 2,{ass_time(end)},{row_end},Active,,0,0,0,,{{{pos}\\1c&H{settled}&\\clip({round(x)},0,{round(right)},{height})}}{label}')
    events=row_gradient_layers(events,baseline,font_size,width,height,motion,theme,geometry)
    if motion:
        # Every overlay uses offsets from its own event start to the SAME
        # media-time handoff, including a syllable still filling during exit.
        distance=88 if height>width else 66
        animated=[]
        for event in events:
            fields=event.split(',',9)
            h,m,s=fields[1].split(':');at=int(h)*3600+int(m)*60+float(s)
            move_start=max(0,round((motion['leave']-at)*1000))
            move_end=max(0,round((motion['leave']+.48-at)*1000))
            fraction=max(0,min(1,(at-motion['leave'])/.48))
            position=(f'\\move({width/2:.3f},{baseline+distance*fraction:.3f},{width/2:.3f},{baseline+distance},{move_start},{move_end})'
                      if move_end else f'\\pos({width/2:.3f},{baseline+distance})')
            event=event.replace(f'\\pos({width/2:.3f},{baseline})',position)
            shrink_fraction=max(0,min(1,(at-motion['shrink'])/.48))
            event=event.replace(f'\\fscx{scale*100:.4f}',f'\\fscx{scale*(1-.35*shrink_fraction)*100:.4f}\\fscy{(1-.35*shrink_fraction)*100:.4f}')
            shrink_start=max(0,round((motion['shrink']-at)*1000));shrink_end=max(1,round((motion['shrink']+.48-at)*1000))
            event=event.replace('}',f'\\t({shrink_start},{shrink_end},\\fscx{scale*65:.4f}\\fscy65)'+'}',1)
            fade_start=max(0,round((motion['fade']-at)*1000));fade_end=max(1,round((motion['end']-at)*1000))
            event=event.replace('}',f'\\t({fade_start},{fade_end},\\alpha&HFF&)'+ '}',1)
            animated.append(event)
        if segment['start']>motion['enter']:
            milliseconds=round((motion['settled']-motion['enter'])*1000)
            entry_baseline=830 if height>width else 390
            position=(f'\\move({width/2},{entry_baseline},{width/2},{baseline},0,{milliseconds})'
                      if milliseconds else f'\\pos({width/2},{baseline})')
            size=(f'\\fs{font_size*.65:.3f}\\t(0,{milliseconds},1.5,\\fs{font_size})'
                  if milliseconds else f'\\fs{font_size}')
            animated.insert(0,f'Dialogue: 1,{ass_time(motion["enter"])},{row_start},Active,,0,0,0,,{{\\an2{position}{size}\\fscx{scale*100:.4f}\\q2\\bord1\\shad0\\fad(100,0)\\1c&HE9E2DC&}}{label}')
        if segment['end']>segment['start'] and any(
                not word.get('needs_review') and word.get('timing_source')!='estimated' for word in words):
            animated.append(phrase_meter_event(segment['start'],segment['end'],width,height,color))
        for word, (left, right) in zip(words, geometry['boxes'] if geometry else []):
            start=max(segment['start'],word['start'])
            end=min(word['end'],display_end)
            if end<=start or word.get('needs_review') or word.get('timing_source')=='estimated':
                continue
            at=lambda time: baseline+10+distance*max(0,min(1,(time-motion['leave'])/.48))
            travel=max(1,round((end-start)*1000))
            marker='m -7 0 l 0 -5 7 0 0 5'
            animated.append(f'Dialogue: 4,{ass_time(start)},{ass_time(end)},Active,,0,0,0,,'
                            f'{{\\an7\\move({left},{at(start):.2f},{right},{at(end):.2f},0,{travel})'
                            f'\\bord0\\shad0\\1c&H{color}&\\p1}}{marker}')
        return animated
    return events


def gradient_masks(theme, width, height, baseline, font_size):
    """Disjoint ASS clips apply a vertical gradient to the timed primary fill."""
    colors={'gold':((255,241,172),(244,154,85)), 'neon':((176,255,241),(102,153,255)),
            'cyberpunk':((255,178,237),(170,121,255)), 'emerald':((196,255,226),(63,188,169))}
    light,dark=colors.get(theme,colors['gold'])
    cuts=[0]+[round(baseline-font_size+i*font_size/12) for i in range(13)]+[height]
    result=[]
    for top,bottom in zip(cuts,cuts[1:]):
        amount=max(0,min(1,((top+bottom)/2-(baseline-font_size))/font_size))
        r,g,b=[round(a+(z-a)*amount) for a,z in zip(light,dark)]
        result.append(f'{{\\clip(0,{top},{width},{bottom})\\1c&H{b:02X}{g:02X}{r:02X}&}}')
    return result


def ambient_events(duration, width, height):
    from karaoke_timing import ass_time
    events=[]
    for index in range(14):
        x=24+(index*13)%32 if index%2==0 else width-24-(index*13)%32
        start=index*.65
        while start<duration:
            events.append(f'Dialogue: -1,{ass_time(start)},{ass_time(start+12)},Active,,0,0,0,,{{\\an7\\move({x},{height-70},{x+12},170)\\fad(1800,1800)\\1c&HDDCCBB&\\alpha&H90&\\bord0\\shad0\\p1}}m 0 0 l 3 0 3 3 0 3')
            start+=12
    return events


def studio_background(directory, theme='gold', vertical=False, layer='all'):
    from PIL import Image, ImageDraw, ImageFont
    import numpy as np
    palette = {'gold': (243, 187, 91), 'neon': (91, 208, 234),
               'cyberpunk': (220, 105, 241), 'emerald': (87, 218, 172)}
    accent = palette.get(theme, palette['gold'])
    path = Path(directory) / f'studio_editorial_v15_{layer}_{theme if theme in palette else "gold"}_{"portrait" if vertical else "landscape"}.png'
    if path.exists():
        return path
    width, height = (1080, 1920) if vertical else (1920, 1080)
    if layer in ('all','background'):
        y, x = np.mgrid[0:height:2, 0:width:2].astype(float)
        x /= width; y /= height
        tint = np.array(accent, dtype=float)
        indigo = np.array((80, 83, 187), dtype=float)
        base = np.zeros((*x.shape, 3)) + [7, 9, 19]
        left_haze = np.exp(-(((x-.03)/.54)**2+((y-.86)/.43)**2)*2)
        right_haze = np.exp(-(((x-.91)/.52)**2+((y-.24)/.43)**2)*2)
        base += left_haze[...,None]*indigo*.34 + right_haze[...,None]*tint*.19

        # Long light folds sweep in from opposite edges, with a dark center behind lyrics.
        folds = (
            (.22-.43*x+.12*np.sin(3.9*x+.4), .62, tint, .60),
            (.34-.47*x+.17*np.sin(3.6*x-.15), .69, tint*.70+indigo*.30, .40),
            (.65+.40*x+.15*np.sin(3.7*x+.6), .30, indigo, .55),
            (.78+.33*x+.09*np.sin(3.8*x+.75), .25, tint*.38+indigo*.62, .32),
        )
        for path_y, focus_x, color, strength in folds:
            distance = y-path_y
            taper = np.exp(-((x-focus_x)/.37)**2)
            body = np.exp(-(distance/.061)**2)*.40
            highlight = np.exp(-((distance-.016)/.011)**2)*.55
            edge = np.exp(-((distance+.016)/.0045)**2)*.12
            base += ((body+highlight+edge)*taper*strength)[...,None]*color
        vignette = np.clip(((x-.5)/.85)**2+((y-.46)/.88)**2,0,1)
        base *= 1-.31*vignette[...,None]
        base += np.random.default_rng(7).uniform(0,2.2,(*x.shape,1))
        image = Image.fromarray(base.clip(0,255).astype('uint8')).resize((width,height),Image.Resampling.BICUBIC).convert('RGBA')
    else:
        image = Image.new('RGBA',(width,height))
    layers = {}
    def sheet(name):
        layers[name] = Image.new('RGBA', image.size)
        return ImageDraw.Draw(layers[name])

    draw = sheet('stage')
    side = 68 if vertical else 94
    top,bottom = (746, 1184) if vertical else (300, 704)
    right = width-side
    draw.rounded_rectangle((side,top+13,right,bottom+13),radius=32,fill=(0,0,0,143))
    draw.rounded_rectangle((side,top,right,bottom),radius=32,
                           fill=(13,16,25,247),outline=(126,137,167,102),width=1)
    card_w,card_h=right-side,bottom-top
    face=Image.new('RGBA',(card_w,card_h))
    face_draw=ImageDraw.Draw(face)
    for row in range(card_h):
        fraction=row/card_h
        glow=(1-fraction)**2
        fill=tuple(round(value+glow*channel*.081+fraction*3) for value,channel in zip((11,14,23),accent))
        face_draw.line((0,row,card_w,row),fill=(*fill,250))
    face_mask=Image.new('L',face.size)
    ImageDraw.Draw(face_mask).rounded_rectangle((1,1,card_w-2,card_h-2),radius=31,fill=255)
    layers['stage'].paste(face,(side,top),face_mask)
    draw.rounded_rectangle((side+34,top-1,side+124,top+4),radius=2,fill=(*accent,222))
    draw = sheet('upcoming')
    card_top,card_bottom = upcoming_card_bounds(vertical)
    card_left,card_right = side+32,right-32
    split=176 if vertical else 214
    middle=(card_top+card_bottom)/2
    draw.rounded_rectangle((card_left,card_top,card_right,card_bottom),radius=20,
                           fill=(31,37,54,238))
    draw.rounded_rectangle((card_left+12,card_top+11,card_left+split-12,card_bottom-11),
                           radius=13,fill=(*accent,255))
    try:
        font = ImageFont.truetype(str(LYRIC_FONT),21 if vertical else 24)
        draw.text((card_left+split/2,middle),'SIRADAKİ',font=font,anchor='mm',fill=(16,19,29,255))
    except OSError:
        pass
    draw = sheet('progress')
    draw.rounded_rectangle((91,176,width-91,234),radius=18,fill=(17,21,34,226))
    draw.rounded_rectangle((110,202,width-258,208),radius=3,fill=(91,103,131,255))
    draw = sheet('phrase')
    rail_x,rail_y = (116,1150) if vertical else (180,674)
    draw.rounded_rectangle((rail_x,rail_y,width-rail_x,rail_y+4),radius=2,fill=(72,76,94,255))

    draw = sheet('spectrum')
    meter_bottom = 1504 if vertical else 914
    meter_top = meter_bottom - (112 if vertical else 80)
    draw.rounded_rectangle((side,meter_top-24,right,meter_bottom+24),
                           radius=23,fill=(15,19,31,232))
    draw.line((side+27,meter_top-23,right-27,meter_top-23),fill=(*accent,105),width=2)
    for tick in range(1,5):
        tick_x=side+(right-side)*tick/5
        draw.line((tick_x,meter_top+4,tick_x,meter_bottom+8),fill=(62,65,81,255),width=1)
    if layer == 'all':
        for artwork in layers.values():
            image = Image.alpha_composite(image,artwork)
    elif layer != 'background':
        image = layers[layer]
    temporary=path.with_name(path.stem+uuid.uuid4().hex+'.png')
    image.save(temporary);os.replace(temporary,path)
    return path
