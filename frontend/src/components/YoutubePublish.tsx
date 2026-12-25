'use client';
import {useEffect,useState} from 'react';

async function post(action:string,body:unknown={}){
  const res=await fetch('http://127.0.0.1:8000/api/youtube/'+action,{
    method:'POST',headers:{'Content-Type':'application/json','X-UVR-Studio':'youtube'},
    body:JSON.stringify(body)
  });
  const data=await res.json();
  if(!res.ok)throw Error(typeof data.detail==='string'?data.detail:'YouTube bilgilerini kontrol edin.');
  return data;
}

const field='mt-1 w-full rounded-xl border border-white/15 bg-zinc-950/70 p-3 text-sm text-white focus:border-violet-400';
const button='rounded-xl bg-violet-400/15 px-4 py-2 font-semibold text-violet-200 hover:bg-violet-400/25 disabled:opacity-50';
const visibility:Record<string,string>={private:'Gizli',unlisted:'Liste dışı',public:'Herkese açık'};

type ChannelVideo={id:string;title:string;privacy:string;date:string;files:string[]};

export function YoutubeHistory({project,artist,song}:{project:string;artist:string;song:string}){
  const [rows,setRows]=useState<ChannelVideo[]>([]);
  const [state,setState]=useState('');
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    const update=()=>refresh(n=>n+1);
    window.addEventListener('uvr-youtube-uploaded',update);
    return ()=>window.removeEventListener('uvr-youtube-uploaded',update);
  },[]);
  useEffect(()=>{
    let current=true;
    setRows([]);
    setState('Kanal kontrol ediliyor…');
    const timer=setTimeout(async()=>{
      try{
        const data=await post('history',{project,artist,song,refresh:revision>0});
        if(current){setRows(data);setState(data.length?'':'Bu çalışma için eşleşme bulunamadı.')}
      }catch{
        if(current)setState('Kanal geçmişi alınamadı. YouTube bağlantısını kontrol edin.');
      }
    },450);
    return ()=>{current=false;clearTimeout(timer)};
  },[project,artist,song,revision]);
  return <section className="mb-3 rounded-2xl border border-white/10 bg-white/[.03] px-4 py-3 text-xs">
    <div className="flex flex-wrap items-center gap-3">
      <strong className="text-sm text-zinc-100">YouTube · @orjinalkaraoke</strong>
      <span role="status" className="text-zinc-300">{state||rows.length+' kanal eşleşmesi'}</span>
      <button type="button" className="ml-auto text-violet-200 hover:underline" onClick={()=>refresh(n=>n+1)}>Yenile</button>
    </div>
    <div className="max-h-44 divide-y divide-white/10 overflow-y-auto custom-scrollbar">
      {rows.map(row=><div key={row.id} className="mt-2 flex flex-wrap items-center gap-3 pt-2">
        <div className="min-w-0 flex-1 basis-60">
          <p className="break-words font-semibold text-white">{row.title}</p>
          <p className="mt-1 text-zinc-300">{new Date(row.date).toLocaleDateString('tr-TR')} · {visibility[row.privacy]||'Görünürlük bilinmiyor'} · <span className={row.files.length?'text-emerald-300':'text-amber-200'}>{row.files.length?'Aynı dosya yüklendi · '+row.files.join(', '):'Başlık eşleşmesi'}</span></p>
        </div>
        <a className={button} href={'https://youtu.be/'+row.id} target="_blank" rel="noreferrer">YouTube’da aç ↗</a>
      </div>)}
    </div>
  </section>;
}

export default function YoutubePublish(video:{file:string;artist:string;song:string}){
  const [open,show]=useState(false);
  const [connected,connect]=useState(false);
  const [busy,wait]=useState('');
  const [error,warn]=useState('');
  const [ticket,setTicket]=useState('');
  const [title,setTitle]=useState('');
  const [description,setDescription]=useState('');
  const [raw,setRaw]=useState('');
  const [privacy,setPrivacy]=useState('public');
  const [kids,setKids]=useState('no');
  const [result,finish]=useState<{id:string;privacy:string}>();
  const tags=raw.split(',').map(t=>t.trim()).filter(Boolean);
  const size=tags.join(',').length+2*tags.filter(t=>t.includes(' ')).length;
  const bytes=new TextEncoder().encode(description).length;
  async function run(label:string,fn:()=>Promise<void>){
    wait(label);warn('');
    try{await fn()}catch(e){warn(e instanceof Error?e.message:'Bağlantı kurulamadı.')}
    finally{wait('')}
  }
  function prepare(){
    show(true);
    void run('AI Studio başlık, açıklama ve etiketleri hazırlıyor…',async()=>{
      const status=await post('status');
      connect(status.connected);
      if(!status.configured)throw Error('Bu Windows hesabında UVR YouTube istemcisi kurulu değil.');
      const data=await post('draft',video);
      setTitle(data.title);setDescription(data.description);setRaw(data.tags.join(', '));setTicket(data.ticket);
    });
  }
  function upload(){
    if(!window.confirm(video.file+'\n'+title+'\n@orjinalkaraoke · '+visibility[privacy]+' · Çocuklara özel: '+(kids==='yes'?'Evet':'Hayır')+'\nBu ayarlarla YouTube’a yüklemeyi onaylıyor musun?'))return;
    void run('Kanal kontrol ediliyor ve video yüklemeye hazırlanıyor…',async()=>{
      const body={ticket,title,description,tags,privacy,kids:kids==='yes',approved:true};
      let data=await post('upload',body);
      if(data.duplicates){
        const duplicates:ChannelVideo[]=data.duplicates;
        const reason=duplicates.some(row=>row.files.length)?'Bu dosyayı daha önce yüklediniz.':'Kanalda aynı şarkıya ait olabilecek video var.';
        const list=duplicates.slice(0,4).map(row=>row.title+' · '+new Date(row.date).toLocaleDateString('tr-TR')).join('\n');
        if(!window.confirm(reason+'\n\n'+list+'\n\nYine de @orjinalkaraoke kanalına ikinci bir kopya yüklensin mi?'))return;
        wait('YouTube’a yükleniyor…');
        data=await post('upload',{...body,repeat:data.repeat});
      }
      if(!data.id)throw Error('Yükleme doğrulanamadı. Kanal geçmişini yenileyin.');
      setTicket('');
      finish(data);
      if(data.historyWarning)warn('Video yüklendi ancak yerel dosya eşleşmesi kaydedilemedi.');
      window.dispatchEvent(new Event('uvr-youtube-uploaded'));
    });
  }
  if(!open)return <button type="button" className={button} onClick={prepare}>YouTube için AI taslağı hazırla · @orjinalkaraoke</button>;
  return <section className="rounded-2xl border border-white/10 bg-black/25 p-4 text-xs text-zinc-300">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <strong className="text-sm text-white">YouTube · Orjinal Karaoke <span className="text-violet-300">@orjinalkaraoke</span></strong>
      {!result&&<button type="button" disabled={!!busy} className={button} onClick={()=>run('Google’da Orjinal Karaoke kanalını seçin…',async()=>{
        connect(false);connect((await post('connect')).connected);
      })}>{connected?'Bağlı · Yeniden bağla':'Kanalı bağla'}</button>}
    </header>
    {result?<a className="text-emerald-300 underline" href={'https://youtu.be/'+result.id} target="_blank" rel="noreferrer">Yüklendi · {visibility[result.privacy]||'Görünürlüğü kontrol et'} · YouTube’da aç</a>:
    <fieldset disabled={!!busy} className="min-w-0 space-y-3">
      <p className="break-all">{video.file}</p>
      <label className="block">Başlık · {title.length}/100<input className={field} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label className="block">Açıklama · {bytes}/5000 bayt<textarea rows={8} className={field} value={description} onChange={e=>setDescription(e.target.value)}/></label>
      <label className="block">Etiketler · virgülle ayır · {size}/500<textarea rows={3} className={field} value={raw} onChange={e=>setRaw(e.target.value)}/></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Görünürlük<select className={field} value={privacy} onChange={e=>setPrivacy(e.target.value)}>{Object.entries(visibility).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Çocuklara özel mi?<select className={field} value={kids} onChange={e=>setKids(e.target.value)}><option value="">Seçin</option><option value="yes">Evet</option><option value="no">Hayır</option></select></label>
      </div>
      <p>Her yeni videoda “Herkese açık” ve “Hayır” seçilir. Yüklemeden önce bu videoya uygun olduğunu kontrol edin.</p>
      <div className="flex flex-wrap justify-between gap-2">
        <button type="button" className={button} onClick={prepare}>AI taslağını yenile</button>
        <button type="button" disabled={!ticket||!connected||!kids||!title.trim()||title.length>100||bytes>5000||size>500||/[<>]/.test(title+description)}
          className="rounded-xl bg-violet-300 px-4 py-2 font-bold text-zinc-950 disabled:opacity-40" onClick={upload}>Onayla ve YouTube’a yükle</button>
      </div>
    </fieldset>}
    {busy&&<p role="status" className="mt-3 text-violet-200">{busy}</p>}
    {error&&<p role="alert" className="mt-3 text-rose-300">{error}</p>}
  </section>
}
