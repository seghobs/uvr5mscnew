'use client';
import { Eye,EyeOff,ArrowUp,ArrowDown,RotateCcw } from 'lucide-react';
import {useEffect,useRef} from 'react';
import {cardLayers,cardStyles,cardMotions,layerDefaults,layerEffects,layerFonts,layerNames,layerOrder,type KaraokeDesign,type LayerId,type LayerStyle} from '@/lib/karaoke-design';

export function KaraokeLayers({design,selected,onSelect,onChange,onReset,onPlayMotion}:{
  design:KaraokeDesign;selected:LayerId;onSelect:(id:LayerId)=>void;
  onChange:(design:KaraokeDesign)=>void;onReset:()=>void;onPlayMotion:()=>void;
}){
  const style=design[selected]??layerDefaults(selected);
  const stack=[...layerOrder].sort((a,b)=>(design[b]?.order??layerDefaults(b).order)-(design[a]?.order??layerDefaults(a).order));
  const list=useRef<HTMLUListElement>(null),selectedRow=useRef<HTMLLIElement>(null);
  useEffect(()=>{
    const panel=list.current,row=selectedRow.current;
    if(!panel||!row)return;
    const top=row.offsetTop,bottom=top+row.offsetHeight;
    if(top<panel.scrollTop)panel.scrollTop=top;
    else if(bottom>panel.scrollTop+panel.clientHeight)panel.scrollTop=bottom-panel.clientHeight;
  },[selected,style.order]);
  const set=(id:LayerId,patch:Partial<LayerStyle>)=>onChange({...design,[id]:{...(design[id]??layerDefaults(id)),...patch}});
  const move=(direction:number)=>{
    const neighbor=stack[stack.indexOf(selected)+direction];
    if(!neighbor)return;
    const other=design[neighbor]??layerDefaults(neighbor);
    onChange({...design,[selected]:{...style,order:other.order},[neighbor]:{...other,order:style.order}});
  };
  const field='min-w-0 w-full rounded-lg border border-white/10 bg-[#292436] px-2 py-1.5 text-sm text-white';
  const hasFont=['title','active','upcoming','cue','progress'].includes(selected);
  return <section className="space-y-3 rounded-2xl border border-white/10 bg-[#14121c] p-4" aria-label="Katman editörü">
    <div className="flex items-center justify-between">
      <h3 className="text-sm font-semibold text-white">Katmanlar</h3>
      <div className="flex gap-1 text-violet-200">
        <button type="button" className="rounded p-1 hover:bg-white/10 disabled:opacity-30" aria-label="Katmanı öne al" disabled={stack[0]===selected} onClick={()=>move(-1)}><ArrowUp size={16}/></button>
        <button type="button" className="rounded p-1 hover:bg-white/10 disabled:opacity-30" aria-label="Katmanı arkaya al" disabled={stack.at(-1)===selected} onClick={()=>move(1)}><ArrowDown size={16}/></button>
      </div>
    </div>
    <ul ref={list} className="relative max-h-48 space-y-1 overflow-y-auto custom-scrollbar">
      {stack.map(id=>{
        const visible=design[id]?.visible??true;
        return <li key={id} ref={id===selected?selectedRow:null} className={`flex items-center rounded-lg border ${id===selected?'border-violet-400/50 bg-violet-400/15':'border-transparent bg-white/5'}`}>
          <button type="button" aria-pressed={id===selected} className="flex-1 px-3 py-2 text-left text-xs text-zinc-100" onClick={()=>onSelect(id)}>{layerNames[id]}</button>
          <button type="button" className="p-2 text-violet-200" aria-label={`${layerNames[id]} ${visible?'gizle':'göster'}`} onClick={()=>set(id,{visible:!visible})}>{visible?<Eye size={15}/>:<EyeOff size={15}/>}</button>
        </li>;
      })}
    </ul>
    <h4 className="border-t border-white/10 pt-3 text-xs font-semibold text-violet-200">{layerNames[selected]}</h4>
    <div className="grid grid-cols-2 gap-2">
      {([['x','Yatay (%)',-100,100,.1],['y','Dikey (%)',-100,100,.1],['scale','Ölçek',.1,4,.05],['rotation','Döndürme (°)',-180,180,1],['opacity','Opaklık',0,1,.05]] as const).map(([key,label,min,max,step])=>
        <label key={key} className="space-y-1 text-xs text-zinc-300">{label}<input className={field} type="number" min={min} max={max} step={step} value={style[key]} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))set(selected,{[key]:Math.max(min,Math.min(max,e.target.valueAsNumber))});}}/></label>)}
      <label className="space-y-1 text-xs text-zinc-300">Efekt<select className={field} value={style.effect} onChange={e=>set(selected,{effect:e.target.value as LayerStyle['effect']})}>{Object.entries(layerEffects).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      {hasFont&&<label className="space-y-1 text-xs text-zinc-300">Font<select className={field} value={style.font} onChange={e=>set(selected,{font:e.target.value as LayerStyle['font']})}>{Object.entries(layerFonts).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}
      <label className="space-y-1 text-xs text-zinc-300">Renk<div className="flex items-center gap-2"><input aria-label="Katman rengi" type="color" value={style.color||'#ffd700'} onChange={e=>set(selected,{color:e.target.value})}/><button type="button" className="text-violet-200" onClick={()=>set(selected,{color:''})}>Tema</button></div></label>
    </div>
    {cardLayers.includes(selected)&&<div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
      <label className="space-y-1 text-xs text-zinc-300">Kart stili<select className={field} value={style.cardStyle??'theme'} onChange={e=>set(selected,{cardStyle:e.target.value as LayerStyle['cardStyle']})}>{Object.entries(cardStyles).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1 text-xs text-zinc-300">Kart hareketi<select className={field} value={style.cardMotion??'none'} onChange={e=>set(selected,{cardMotion:e.target.value as LayerStyle['cardMotion']})}>{Object.entries(cardMotions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      {([['radius','Köşe (px)',0,80,1],['border','Çerçeve (px)',0,12,1],['motionDuration','Hareket süresi (sn)',.15,3,.05]] as const).map(([key,label,min,max,step])=>
        <label key={key} className="space-y-1 text-xs text-zinc-300">{label}<input className={field} type="number" min={min} max={max} step={step} placeholder="Otomatik" value={style[key]??''} onChange={e=>set(selected,{[key]:Number.isFinite(e.target.valueAsNumber)?Math.max(min,Math.min(max,e.target.valueAsNumber)):undefined})}/></label>)}
      {style.cardMotion&&style.cardMotion!=='none'&&<button type="button" onClick={onPlayMotion} className="self-end rounded-lg bg-violet-400/15 px-2 py-2 text-xs text-violet-100 hover:bg-violet-400/25">Hareketi oynat</button>}
    </div>}
    <button type="button" onClick={onReset} className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-violet-200 hover:bg-white/10"><RotateCcw size={14}/> Katmanı sıfırla</button>
  </section>;
}
