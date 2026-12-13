import type {LyricSegment} from './types';

export type ReviewTarget={row:number;word:number};
const located=(w:{start:number;end:number})=>Number.isFinite(w.start)&&Number.isFinite(w.end)&&w.start>=0&&w.end>w.start;
export const reviewSnapshot=(rows:LyricSegment[])=>JSON.stringify(rows);
export function listeningQueue(rows:LyricSegment[]):ReviewTarget[]{
  const result:ReviewTarget[]=[];let previous=0;
  rows.forEach((r,row)=>r.words?.forEach((w,word)=>{
    const overlap=located(w)&&w.start<previous-1e-7;
    const outside=!located(r)||w.start<r.start||w.end>r.end;
    if(!r.locked&&(w.needs_review||w.timing_source==='estimated'||w.timing_source==='repeat_inferred'||!located(w)||overlap||outside))result.push({row,word});
    if(located(w))previous=Math.max(previous,w.end);
  }));
  return result;
}
export function approveListeningReview(rows:LyricSegment[],snapshot:string,target:ReviewTarget,start:number,end:number,duration:number):LyricSegment[]{
  if(reviewSnapshot(rows)!==snapshot)throw new Error('Sözler veya zamanlar değişti. Güncel bölümü yeniden dinleyin.');
  const row=rows[target.row],word=row?.words?.[target.word];
  if(!word||row.locked)throw new Error('Kelime bulunamadı veya satır kilitli.');
  if(row.words!.map(w=>w.word.trim()).join(' ')!==row.text.trim().split(/\s+/).join(' '))throw new Error('Satır metni kelimelerle uyuşmuyor. Önce satır düzenleyicisinde sözleri düzeltin.');
  if(!located({start,end})||!Number.isFinite(duration)||end>duration)throw new Error('Geçerli başlangıç ve bitiş süreleri girin.');
  const before=rows.flatMap((r,i)=>(r.words||[]).filter((_,j)=>i<target.row||i===target.row&&j<target.word));
  const after=rows.flatMap((r,i)=>(r.words||[]).filter((_,j)=>i>target.row||i===target.row&&j>target.word));
  if(before.some(w=>located(w)&&w.end>start+1e-7)||after.some(w=>located(w)&&w.start<end-1e-7))throw new Error('Bu süre komşu kelimeyle çakışıyor. Sınırları düzeltin.');
  const approved={...word,start,end,timing_source:'manual' as const,needs_review:false};
  if(start!==word.start||end!==word.end){
    delete approved.syllables;delete approved.syllable_reference;
    delete approved.timing_parts;delete approved.timing_parts_reference;
    delete approved.timing_reference;delete approved.alignment_audit;
  }
  const words=row.words!.map((w,i)=>i===target.word?approved:w);
  const good=words.filter(located);
  return rows.map((r,i)=>i===target.row?{...r,words,start:Math.min(...[r.start,...good.map(w=>w.start)].filter(t=>Number.isFinite(t)&&t>=0)),end:Math.max(...[r.end,...good.map(w=>w.end)].filter(Number.isFinite)),
    locked:words.every(w=>located(w)&&w.timing_source==='manual'&&!w.needs_review)}:r);
}
