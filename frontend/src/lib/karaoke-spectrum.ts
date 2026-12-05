// Distinct 100 Hz bands, matching the export's 0–8 kHz visual spectrum.
// Skip DC and work with unclipped float dB values instead of byte saturation.
export function velocityLevels(db:Float32Array,sampleRate:number,fftSize:number):number[] {
  const hzPerBin=sampleRate/fftSize;
  return Array.from({length:80},(_,i)=>{
    const first=Math.max(1,Math.ceil(Math.max(40,i*100)/hzPerBin));
    const last=Math.min(db.length,Math.ceil((i+1)*100/hzPerBin));
    let peak=0;
    for(let j=first;j<last;j++)if(Number.isFinite(db[j]))peak=Math.max(peak,Math.pow(10,db[j]/20));
    return Math.min(1,Math.cbrt(2*peak));
  });
}

export async function loadKaraokeSpectrum(file:string,signal?:AbortSignal) {
  const response=await fetch(`/output/${encodeURIComponent(file)}`,{signal});
  if(!response.ok)throw new Error('Ses dosyası açılamadı.');
  const sampleRate=24000, size=2048;
  const audio=await new OfflineAudioContext(1,1,sampleRate).decodeAudioData(await response.arrayBuffer());
  signal?.throwIfAborted();
  const channels=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i));
  const mono=channels[0].map((sample,i)=>channels.length===1?sample:channels.reduce((sum,channel)=>sum+channel[i],0)/channels.length);
  const real=new Float64Array(size),imaginary=new Float64Array(size),db=new Float32Array(size/2);
  const window=Float64Array.from(real,(_,i)=>.42-.5*Math.cos(2*Math.PI*i/size)+.08*Math.cos(4*Math.PI*i/size));
  const cos=Float64Array.from(db,(_,i)=>Math.cos(-2*Math.PI*i/size));
  const sin=Float64Array.from(db,(_,i)=>Math.sin(-2*Math.PI*i/size));
  const reversed=Uint16Array.from(real,(_,i)=>parseInt(i.toString(2).padStart(11,'0').split('').reverse().join(''),2));
  let lastFrame=-1, previous:number[]=[];
  return {duration:audio.duration,levels(time:number){
    const frame=Math.floor(time*60+1e-7);
    if(frame===lastFrame)return previous;
    lastFrame=frame;
    const offset=Math.round(frame*sampleRate/60)-size;
    for(let i=0;i<size;i++){real[reversed[i]]=(mono[offset+i]??0)*window[i];imaginary[i]=0;}
    for(let width=2;width<=size;width*=2){
      const half=width/2;
      for(let base=0;base<size;base+=width){
        for(let j=0;j<half;j++){
          const a=base+j,b=a+half,phase=j*size/width;
          const r=real[b]*cos[phase]-imaginary[b]*sin[phase];
          const im=real[b]*sin[phase]+imaginary[b]*cos[phase];
          real[b]=real[a]-r;imaginary[b]=imaginary[a]-im;
          real[a]+=r;imaginary[a]+=im;
        }
      }
    }
    for(let i=0;i<db.length;i++)db[i]=20*Math.log10(Math.hypot(real[i],imaginary[i])/size);
    previous=velocityLevels(db,sampleRate,size);
    return previous;
  }};
}
