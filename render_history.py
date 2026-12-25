"""Completed exports, independent of the renderer's build-specific cache."""
import hashlib
import json
import re
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from video_filename import video_stem


def record_path(path):
    key = hashlib.sha256(path.name.casefold().encode()).hexdigest()
    return path.parent / '.render-history' / (key+'.json')


def record_export(path, req):
    tmp = None
    try:
        info = path.stat()
        entry = dict(project=req.inst_file, artist=req.artist or '', title=req.title or '',
                     size=info.st_size, stamp=info.st_mtime_ns)
        dest = record_path(path)
        dest.parent.mkdir(exist_ok=True)
        with NamedTemporaryFile('w', dir=dest.parent, delete=False) as f:
            tmp = Path(f.name)
            json.dump(entry, f)
        tmp.replace(dest)
    except OSError:
        if tmp:
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass


@lru_cache(maxsize=256)
def inspect_video(path, size, stamp):
    probe = shutil.which('ffprobe') or Path(__file__).parent/'tools/setup-runtime/ffmpeg/bin/ffprobe.exe'
    if not Path(probe).is_file():
        return {}
    try:
        raw = subprocess.check_output([str(probe), '-v','error','-select_streams','V:0',
            '-show_entries','stream=width,height,avg_frame_rate:format=duration',
            '-of','json',str(path)], stderr=subprocess.DEVNULL, timeout=4,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        obj = json.loads(raw)
        stream = obj['streams'][0]
        num, den = map(float,stream['avg_frame_rate'].split('/'))
        return dict(width=stream['width'], height=stream['height'], fps=round(num/den),
                    seconds=round(float(obj['format']['duration'])))
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError, ZeroDivisionError):
        return None


def history(root, project, artist, title):
    prefix = video_stem(artist,title)
    legacy = re.compile(re.escape(prefix)+r'(?: \( [^\r\n]* \))?(?: \(\d+\))?', re.I)
    result = []
    for path in root.glob('*.mp4'):
        try:
            if path.is_symlink() or not path.is_file():
                continue
            info = path.stat()
            if not info.st_size:
                continue
            dest = record_path(path)
            if dest.exists():
                data = json.loads(dest.read_text())
                if (data['project'] != project or data['size'] != info.st_size
                        or data['stamp'] != info.st_mtime_ns):
                    continue
                matched = True
            elif artist.strip() and title.strip() and legacy.fullmatch(path.stem):
                matched = False
                data = dict(artist=artist,title=title)
            else:
                continue
            details = inspect_video(path,info.st_size,info.st_mtime_ns)
            if details is not None:
                result.append(dict(file=path.name,artist=data['artist'],title=data['title'],
                    size=info.st_size,modified=info.st_mtime,matched=matched,**details))
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return sorted(result,key=lambda row:row['modified'],reverse=True)
