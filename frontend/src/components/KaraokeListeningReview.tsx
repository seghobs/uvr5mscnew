'use client';
import {useStudioPlaybackStop} from '@/lib/studio-playback';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import type {LyricSegment} from '@/lib/types';
import {listeningQueue,reviewSnapshot,ReviewTarget} from '@/lib/listening-review';

type Props={rows:LyricSegment[];source:string;duration:number;disabled:boolean;onClose:()=>void;
  onApprove:(snapshot:string,target:ReviewTarget,start:number,end:number)=>void};
export function KaraokeListeningReview(props:Props){
  const queue=useMemo(()=>listeningQueue(props.rows),[props.rows]);const [index,setIndex]=useState(0);
  const snapshot=useMemo(()=>reviewSnapshot(props.rows),[props.rows]);
  const target=queue[index%Math.max(1,queue.length)];
  return <section aria-label="Dinleyerek zaman doğrulama" className="shrink-0 border-b border-violet-300/20 bg-violet-400/5 px-6 py-3">
    <div className="flex justify-between gap-3 text-sm"><strong>Dinle, düzelt ve koru · {queue.length} kelime bekliyor</strong><button onClick={props.onClose}>Kapat</button></div>
    {target?<ReviewWord key={props.source+snapshot+target.row+':'+target.word} {...props} target={target} onSkip={()=>setIndex(i=>(i+1)%queue.length)}/>:<p className="mt-2 text-sm">Dinleme kuyruğu tamamlandı. Kilitli satırları düzenlemek için önce kilidini açın.</p>}
  </section>;
}
function ReviewWord({rows,source,duration,disabled,onApprove,target,onSkip}:Props&{target:ReviewTarget;onSkip:()=>void}){
  const row=rows[target.row],word=row.words![target.word],snapshot=useMemo(()=>reviewSnapshot(rows),[rows]);
  const [start,setStart]=useState(String(word.start));const [end,setEnd]=useState(String(word.end));
  const [heard,setHeard]=useState('');const [playing,setPlaying]=useState(false);const [error,setError]=useState('');
  const [speed,setSpeed]=useState(1);const audio=useRef<HTMLAudioElement|null>(null);const generation=useRef(0);
  const a=start.trim()?Number(start):NaN,b=end.trim()?Number(end):NaN;
  const valid=Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b>a&&b<=duration;
  const textKey=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('tr').replace(/[\p{P}\p{S}\s]/gu,'');
  const reference=rows.flatMap((r,ri)=>(r.words||[]).filter((w,wi)=>(ri!==target.row||wi!==target.word)
    &&textKey(w.word)===textKey(word.word)&&!w.needs_review&&!['estimated','repeat_inferred'].includes(w.timing_source||'')
    &&Number.isFinite(w.start)&&Number.isFinite(w.end)&&w.start>=0&&w.end>w.start&&w.end<=duration))[0];
  const signature=JSON.stringify([source,snapshot,target,start,end]);
  const stop=()=>{generation.current++;if(audio.current){audio.current.pause();audio.current.onloadedmetadata=null;audio.current.ontimeupdate=null;audio.current.onended=null;audio.current.onerror=null;}setPlaying(false);};
  useStudioPlaybackStop(stop);
  useEffect(()=>()=>{generation.current++;audio.current?.pause();if(audio.current){audio.current.src='';audio.current.load();}},[]);
  useEffect(()=>{if(disabled){stop();setHeard('');}},[disabled]);
  const listen=async(other?:{start:number;end:number})=>{
    stop();setHeard('');setError('');const id=generation.current;
    const first=Math.max(0,(other?.start??(valid?a:row.start))-.3),last=Math.min(duration,(other?.end??(valid?b:row.end))+.3);
    if(!Number.isFinite(last)||last<=first){setError('Önce satıra geçerli bir ses aralığı verin.');return;}
    const player=new Audio(`/output/${encodeURIComponent(source)}`);audio.current=player;
    player.defaultPlaybackRate=speed;player.playbackRate=speed;player.preservesPitch=true;
    let began=0,finished=false;
    const fail=()=>{if(id===generation.current){stop();setError('Ses çalınamadı. Yeniden deneyin.');}};
    const finish=()=>{
      if(finished||id!==generation.current)return;finished=true;
      const complete=player.currentTime>=last-.05&&(performance.now()-began)/1000>=(last-first)/speed-.15;
      stop();if(complete&&valid&&!other)setHeard(signature);
    };
    player.onerror=fail;player.onended=finish;
    player.ontimeupdate=()=>{if(player.currentTime>=last)finish();};
    player.onloadedmetadata=async()=>{
      if(id!==generation.current)return;
      if(last>player.duration+.05){fail();return;}
      player.playbackRate=speed;
      player.currentTime=first;
      try{began=performance.now();await player.play();if(id===generation.current)setPlaying(true);else player.pause();}catch{fail();}
    };
    player.load();
  };
  const edit=(setter:(v:string)=>void,value:string)=>{stop();setHeard('');setError('');setter(value);};
  return <div className="mt-3 space-y-2 text-sm">
    <p className="text-white/60">Satır {target.row+1} · {row.text}</p><strong className="block text-lg">{word.word}</strong>
    <div className="flex flex-wrap items-center gap-3">
      <label>Başlangıç (sn) <input aria-label="Kontrol başlangıç saniyesi" className="w-28 rounded bg-black/30 p-2" type="number" min="0" step="0.01" value={start} disabled={disabled} onChange={e=>edit(setStart,e.target.value)}/></label>
      <label>Bitiş (sn) <input aria-label="Kontrol bitiş saniyesi" className="w-28 rounded bg-black/30 p-2" type="number" min="0" step="0.01" value={end} disabled={disabled} onChange={e=>edit(setEnd,e.target.value)}/></label>
      <label>Dinleme hızı <select className="rounded bg-black/30 p-2" value={speed} disabled={disabled||playing} onChange={e=>setSpeed(Number(e.target.value))}><option value={1}>Normal</option><option value={.75}>Yavaş · 0,75×</option><option value={.5}>Yavaş · 0,5×</option></select></label>
      <button className="karaoke-action" disabled={disabled} onClick={()=>playing?stop():void listen()}>{playing?'Durdur':'Bölümü dinle'}</button>
      {reference&&<button className="karaoke-action" disabled={disabled||playing} onClick={()=>void listen(reference)}>Diğer tekrarını dinle</button>}
      <button className="karaoke-action karaoke-action-primary" disabled={disabled||!valid||heard!==signature||playing} onClick={()=>{try{onApprove(snapshot,target,a,b);}catch(e){setHeard('');setError(e instanceof Error?e.message:'Onaylanamadı.');}}}>Dinledim, doğru · Onayla ve koru</button>
      <button className="karaoke-action" disabled={disabled} onClick={()=>{stop();onSkip();}}>Sonraki kelime</button>
    </div>
    <p className="text-xs text-white/60">Sınırları değiştirdikten sonra bölümü yeniden dinleyin. Onaylanan kelime otomatik işlemlerden korunur; satırdaki tüm kelimeler elle onaylandığında satır kilitlenir.</p>
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
  </div>;
}
