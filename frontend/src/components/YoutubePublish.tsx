'use client';
import {useState} from 'react';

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

export default function YoutubePublish(video:{file:string;artist:string;song:string}){
  const [open,show]=useState(false);
  const [connected,connect]=useState(false);
  const [busy,wait]=useState('');
  const [error,warn]=useState('');
  const [ticket,setTicket]=useState('');
  const [title,setTitle]=useState('');
  const [description,setDescription]=useState('');
  const [raw,setRaw]=useState('');
  const [privacy,setPrivacy]=useState('private');
  const [kids,setKids]=useState('');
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
    if(!window.confirm(video.file+'\n'+title+'\n@orjinalkaraoke · '+visibility[privacy]+'\nBu ayarlarla YouTube’a yüklemeyi onaylıyor musun?'))return;
    setTicket('');
    void run('YouTube’a yükleniyor. Bu pencereyi açık tutun…',async()=>{
      finish(await post('upload',{ticket,title,description,tags,privacy,kids:kids==='yes',approved:true}));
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
      <p>Varsayılan görünürlük gizli. Hemen yayınlamak için Herkese açık seçeneğini işaretleyin.</p>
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
