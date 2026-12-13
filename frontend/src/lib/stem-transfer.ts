export type StemPair={vocal:string;instrumental:string};
export type TransferRange={start:number;end:number};

export function matchedInstrumental(vocal:string,instrumentals:string[]){
  const name=vocal.replace(/vocals?|vox/i,'instrumental').toLowerCase();
  return instrumentals.find(candidate=>candidate.toLowerCase()===name)||'';
}

export function waveformRange(first:number,last:number,duration:number):TransferRange|null{
  const start=Math.max(0,Math.min(duration,first,last));
  const end=Math.max(0,Math.min(duration,Math.max(first,last)));
  return Number.isFinite(start)&&Number.isFinite(end)&&end-start>=.05?{start,end}:null;
}

export async function transferStemSelection(pair:StemPair,range:TransferRange,
  options:{amount:number;scope:'selected'|'all';frequency_low?:number;frequency_high?:number}){
  const response=await fetch('/api/audio/transfer',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...pair,...range,...options}),
  });
  const result=await response.json();
  if(!response.ok)throw Error(typeof result.detail==='string'?result.detail:'Aktarım kaydedilemedi');
  return result as StemPair&TransferRange;
}
