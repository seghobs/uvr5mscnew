'use client';
import {useEffect,useRef,useState} from 'react';
import {Play,Pause,RotateCcw,RotateCw,Volume2,VolumeX,Maximize,Minimize,Clapperboard} from 'lucide-react';
import {layerBox,layerDefaults,layerNames,pickKaraokeLayer,type Artwork,type KaraokeDesign,type LayerHit,type LayerId,type LayerStyle} from '@/lib/karaoke-design';
import type {LyricSegment} from '@/lib/types';
import {loadKaraokeSpectrum} from '@/lib/karaoke-spectrum';
import {createKaraokeFrameRenderer,loadKaraokeArtwork,loadKaraokeFonts} from '@/lib/karaoke-frame';

export function KaraokeVideoPreview({file,segments,theme,aspectRatio,header,onPlay,design,selected,motionPreview,onSelect,onTransform,onCommit}:{design:KaraokeDesign;selected:LayerId|null;motionPreview:{id:LayerId;started:number}|null;onSelect:(id:LayerId)=>void;onTransform:(patch:Partial<LayerStyle>,commit?:boolean)=>void;onCommit:()=>void;onPlay:()=>void;file:string;segments:LyricSegment[];theme:string;aspectRatio:string;header:string}) {
  const canvas=useRef<HTMLCanvasElement>(null),audio=useRef<HTMLAudioElement>(null);
  const [error,setError]=useState('');
  const [loadFailed,setLoadFailed]=useState(false);
  const restorePosition=useRef<number|null>(null);
  const reloadAudio=()=>{
    const media=audio.current;if(!media)return;
    restorePosition.current=Number.isFinite(media.currentTime)?media.currentTime:position;
    setError('');setLoadFailed(false);setPlaying(false);media.load();
  };
  const audioFailed=(media:HTMLAudioElement)=>{
    const code=media.error?.code;
    if(code===1)return;
    setPlaying(false);setLoadFailed(true);
    setError(code===3?'Tarayıcı sesi çözemedi. Ses dosyasını yeniden yükleyin.':code===4?'Ses kaynağı açılamadı veya biçimi desteklenmiyor. Yeniden yüklemeyi deneyin.':'Ses bağlantısı kesildi. Kaldığınız süreyi koruyarak yeniden yükleyebilirsiniz.');
  };
  const backdrop=useRef<Artwork>({});
  const artworkKey=`${theme}/${aspectRatio}`;
  const [loadedArtworkKey,setLoadedArtworkKey]=useState('');
  const currentDesign=useRef(design);
  const currentMotion=useRef(motionPreview);
  currentMotion.current=motionPreview;
  const hitLayers=useRef<LayerHit[]>([]);
  currentDesign.current=design;
  const drag=useRef<{x:number;y:number;style:LayerStyle;width:number;height:number;resize:boolean}|null>(null);
  useEffect(()=>{
    let active=true;
    void loadKaraokeArtwork(theme,aspectRatio).then(assets=>{
      if(active){backdrop.current=assets;setLoadedArtworkKey(artworkKey);}
    }).catch(()=>{
      if(active)setError('Video tasarım öğeleri yüklenemedi.');
    });
    return()=>{active=false;};
  },[theme,aspectRatio,artworkKey]);
  const shell=useRef<HTMLElement>(null);
  const [playing,setPlaying]=useState(false),[position,setPosition]=useState(0),[duration,setDuration]=useState(0),[volume,setVolume]=useState(1),[fullscreen,setFullscreen]=useState(false);
  const clock=(t:number)=>`${Math.floor(t/60).toString().padStart(2,'0')}:${Math.floor(t%60).toString().padStart(2,'0')}`;
  const seek=(time:number)=>{if(audio.current){audio.current.currentTime=Math.max(0,Math.min(duration,time));setPosition(audio.current.currentTime);}};
  const toggle=()=>{const media=audio.current;if(!media)return;if(!media.paused)media.pause();else{setError('');void media.play().catch(()=>setError('Oynatma başlatılamadı. Tekrar deneyin.'));}};
  const changeVolume=(value:number)=>{setVolume(value);if(audio.current)audio.current.volume=value;};
  useEffect(()=>{const update=()=>setFullscreen(document.fullscreenElement===shell.current);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update);},[]);
  const toggleFullscreen=async()=>{try{if(document.fullscreenElement===shell.current)await document.exitFullscreen();else await shell.current?.requestFullscreen();}catch{setError('Bu tarayıcı tam ekranı açamadı.');}};
  const meter=useRef<Awaited<ReturnType<typeof loadKaraokeSpectrum>>|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    meter.current=null;
    void loadKaraokeSpectrum(file,controller.signal).then(result=>{
      if(!controller.signal.aborted)meter.current=result;
    }).catch(()=>{});
    return ()=>controller.abort();
  },[file]);
  useEffect(()=>{
    if(!canvas.current)return;
    let cancelled=false;
    const draw=createKaraokeFrameRenderer(canvas.current,segments,theme,aspectRatio,header,duration);
    let frame=0;
    let lastTime=-1,lastDesign:KaraokeDesign|null=null,lastBackdrop:Artwork|null=null,lastLevels:number[]|null=null,lastPoster=false,lastSample=false;
    const tick=()=>{
      const time=audio.current?.currentTime||0;
      const levels=meter.current?.levels(time)??null,poster=time===0&&!!audio.current?.paused;
      const request=currentMotion.current;
      const elapsed=request?(performance.now()-request.started)/1000:Infinity;
      const sample=request&&elapsed<=(currentDesign.current[request.id]?.motionDuration??.55)
        ?{id:request.id,elapsed}:undefined;
      if(sample||lastSample||time!==lastTime||lastDesign!==currentDesign.current||lastBackdrop!==backdrop.current||levels!==lastLevels||poster!==lastPoster){
        lastTime=time;lastDesign=currentDesign.current;lastBackdrop=backdrop.current;lastLevels=levels;lastPoster=poster;
        lastSample=!!sample;
        hitLayers.current=draw(time,levels,lastBackdrop,poster,lastDesign,sample);
      }
      frame=requestAnimationFrame(tick);
    };
    void loadKaraokeFonts().then(()=>{if(!cancelled)tick();});
    return ()=>{cancelled=true;cancelAnimationFrame(frame);};
  },[segments,theme,aspectRatio,header,duration]);
  const vertical=aspectRatio==='9:16',width=vertical?1080:1920,height=vertical?1920:1080;
  const style=selected?(design[selected]??layerDefaults(selected)):null;
  const box=selected?layerBox(selected,vertical):null;
  const pick=(x:number,y:number)=>{
    const bounds=canvas.current!.getBoundingClientRect();
    return pickKaraokeLayer(hitLayers.current,(x-bounds.left)*width/bounds.width,(y-bounds.top)*height/bounds.height);
  };
  const iconButton='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30';
  return <section ref={shell} className="overflow-hidden rounded-3xl border border-white/10 bg-[#17141f] shadow-xl fullscreen:flex fullscreen:flex-col fullscreen:justify-center">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4 sm:px-6">
      <div className="flex items-center gap-3"><span className="rounded-xl bg-indigo-400/10 p-2.5 text-indigo-300"><Clapperboard size={20}/></span><div><h4 className="text-base font-semibold text-white">Stüdyo önizlemesi</h4><p className="mt-0.5 text-xs text-zinc-400">İzle, kontrol et, sonra oluştur.</p></div></div>
      <div className="flex items-center gap-2 text-xs text-zinc-400"><span className={`h-1.5 w-1.5 rounded-full ${playing?'bg-emerald-300':'bg-zinc-500'}`} />{playing?'Oynatılıyor':'Hazır'}<span className="ml-2 rounded-lg border border-white/10 px-2.5 py-1 font-mono">{aspectRatio}</span></div>
    </div>
    <div className="flex items-center justify-center bg-[radial-gradient(ellipse_at_top,_#292235,_#100e16)] p-3 sm:p-4">
      <div className="relative overflow-hidden rounded-xl ring-1 ring-white/10" style={{width:`min(100%, calc(${fullscreen?'70':'46'}dvh * ${vertical?'9 / 16':'16 / 9'}))`,aspectRatio:vertical?'9 / 16':'16 / 9'}}>
        <canvas ref={canvas} aria-label="Karaoke video önizlemesi" className={`block h-full w-full ${selected?'cursor-crosshair':''} ${loadedArtworkKey===artworkKey?'':'invisible'}`}
          onPointerDown={e=>{
            if(!selected)return;
            const id=pick(e.clientX,e.clientY);
            if(id)onSelect(id);
          }} />
        {loadedArtworkKey!==artworkKey&&<div role="status" className="absolute inset-0 grid place-items-center bg-[#101019] text-sm text-zinc-300">{error||'Sahne hazırlanıyor…'}</div>}
        {loadedArtworkKey===artworkKey&&selected&&box&&style&&<div className="pointer-events-none absolute inset-0"
          onPointerMove={e=>{
            const d=drag.current;if(!d)return;
            const dx=(e.clientX-d.x)/d.width,dy=(e.clientY-d.y)/d.height;
            if(d.resize)onTransform({scale:Math.min(4,Math.max(.1,d.style.scale+2*(dx*width/box[2]+dy*height/box[3])/2))});
            else onTransform({x:Math.min(100,Math.max(-100,Math.round((d.style.x+dx*100)*10)/10)),y:Math.min(100,Math.max(-100,Math.round((d.style.y+dy*100)*10)/10))});
          }}
          onLostPointerCapture={()=>{if(drag.current){drag.current=null;onCommit();}}}>
          <button type="button" aria-label={layerNames[selected]+' katmanını taşı'}
            className="pointer-events-auto absolute cursor-move touch-none border-2 border-violet-300 bg-transparent focus-visible:outline focus-visible:outline-white"
            style={{left:`${100*box[0]/width+style.x}%`,top:`${100*box[1]/height+style.y}%`,width:`${100*box[2]/width}%`,height:`${100*box[3]/height}%`,transform:`rotate(${style.rotation}deg) scale(${style.scale})`}}
            onPointerDown={e=>{
              const resize=(e.target as HTMLElement).dataset.resize==='true';
              const hit=resize?selected:pick(e.clientX,e.clientY);
              if(hit&&hit!==selected){onSelect(hit);return;}
              const bounds=canvas.current!.getBoundingClientRect();
              drag.current={x:e.clientX,y:e.clientY,style,width:bounds.width,height:bounds.height,resize};
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onKeyDown={e=>{
              if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
              e.preventDefault();const delta=e.shiftKey?1:.1;
              onTransform({x:Math.max(-100,Math.min(100,style.x+(e.key==='ArrowLeft'?-delta:e.key==='ArrowRight'?delta:0))),y:Math.max(-100,Math.min(100,style.y+(e.key==='ArrowUp'?-delta:e.key==='ArrowDown'?delta:0)))},true);
            }}>
            <span data-resize="true" className="absolute -bottom-1 -right-1 h-3 w-3 cursor-nwse-resize bg-white"/>
          </button>
        </div>}
      </div>
    </div>
    <div className="space-y-3 border-t border-white/[0.06] px-5 py-4 sm:px-6">
      <input type="range" aria-label="Önizleme zaman çizelgesi" min={0} max={duration||1} step={0.01} value={position} disabled={!duration} onChange={e=>seek(Number(e.target.value))} className="block h-1.5 w-full cursor-pointer appearance-none rounded-full accent-violet-300" style={{background:`linear-gradient(to right,#b7a1f5 ${duration?position/duration*100:0}%,#ffffff14 ${duration?position/duration*100:0}%)`}} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 sm:gap-2">
          <button className={iconButton} title="5 saniye geri" aria-label="Önizlemeyi 5 saniye geri sar" disabled={!duration} onClick={()=>seek(position-5)}><RotateCcw size={18}/></button>
          <button className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-300 text-slate-950 shadow-lg shadow-violet-400/10 transition hover:bg-violet-200 disabled:opacity-40" disabled={!duration} aria-label={playing?'Önizlemeyi duraklat':'Önizlemeyi oynat'} onClick={toggle}>{playing?<Pause size={20} fill="currentColor"/>:<Play size={20} fill="currentColor" className="ml-0.5"/>}</button>
          <button className={iconButton} title="5 saniye ileri" aria-label="Önizlemeyi 5 saniye ileri sar" disabled={!duration} onClick={()=>seek(position+5)}><RotateCw size={18}/></button>
          <span className="ml-2 font-mono text-xs tabular-nums text-zinc-400"><span className="text-zinc-100">{clock(position)}</span> / {clock(duration)}</span>
        </div>
        <div className="flex items-center gap-2"><button className={iconButton} aria-label={volume?'Önizleme sesini kapat':'Önizleme sesini aç'} onClick={()=>changeVolume(volume?0:1)}>{volume?<Volume2 size={18}/>:<VolumeX size={18}/>}</button><input aria-label="Önizleme ses seviyesi" type="range" min={0} max={1} step={0.01} value={volume} onChange={e=>changeVolume(Number(e.target.value))} className="w-20 accent-violet-300 sm:w-24"/><span className="mx-2 h-5 w-px bg-white/10"/><button className={iconButton} aria-label={fullscreen?'Tam ekrandan çık':'Önizlemeyi tam ekran aç'} onClick={()=>void toggleFullscreen()}>{fullscreen?<Minimize size={18}/>:<Maximize size={18}/>}</button></div>
      </div>
      <p className="text-[11px] leading-relaxed text-zinc-500">Katman düzeni ve efektler, videoya önizlemedeki yerleşimle işlenir.</p>
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
      {loadFailed&&<button onClick={reloadAudio} className="rounded-xl border border-violet-300/30 bg-violet-300/10 px-4 py-2 text-sm text-violet-200 hover:bg-violet-300/20">Sesi yeniden yükle</button>}
    </div>
    <audio key={file} ref={audio} preload="metadata" src={`/output/${encodeURIComponent(file)}`} className="hidden" onLoadedMetadata={e=>{
      const media=e.currentTarget,total=Number.isFinite(media.duration)?media.duration:0;
      setDuration(total);setError('');setLoadFailed(false);
      if(restorePosition.current!==null&&total>0){media.currentTime=Math.min(restorePosition.current,total);setPosition(media.currentTime);restorePosition.current=null;}
    }} onCanPlay={()=>{setLoadFailed(false);setError('');}} onTimeUpdate={e=>{if(restorePosition.current===null)setPosition(e.currentTarget.currentTime);}} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onPlay={()=>{setError('');setLoadFailed(false);setPlaying(true);onPlay();}} onError={e=>audioFailed(e.currentTarget)} />
  </section>;
}
