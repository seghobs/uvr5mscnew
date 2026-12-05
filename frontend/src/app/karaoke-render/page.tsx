'use client';
import {useEffect,useRef} from 'react';
import {createKaraokeFrameRenderer,karaokeBlockPlan,loadKaraokeArtwork,loadKaraokeFonts} from '@/lib/karaoke-frame';
import {loadKaraokeSpectrum} from '@/lib/karaoke-spectrum';
import type {KaraokeDesign} from '@/lib/karaoke-design';
import type {LyricSegment} from '@/lib/types';

type Scene={file:string;segments:LyricSegment[];theme:string;aspectRatio:string;header:string;design:KaraokeDesign;bitrate?:number};
const fps=60;

function encodeBatch(chunks:Uint8Array<ArrayBuffer>[]):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(new Blob(chunks));
  });
}

export default function KaraokeRenderPage(){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const surface=canvas.current;
    if(!surface)return;
    const entry=window as Window&{
      prepareKaraoke?:(scene:Scene)=>Promise<number>;
      encodeKaraokeBatch?:(first:number,last:number,final:boolean)=>Promise<string>;
      planKaraokeBlocks?:()=>ReturnType<typeof karaokeBlockPlan>;
    };
    let encoder:VideoEncoder|undefined;
    entry.prepareKaraoke=async scene=>{
      if(typeof VideoEncoder==='undefined')throw new Error('WebCodecs video kodlayıcısı kullanılamıyor.');
      const [assets,meter]=await Promise.all([
        loadKaraokeArtwork(scene.theme,scene.aspectRatio),loadKaraokeSpectrum(scene.file),loadKaraokeFonts(),
      ]);
      // The renderer paints an opaque background before compositing any layer.
      surface.getContext('2d',{alpha:false});
      const draw=createKaraokeFrameRenderer(surface,scene.segments,scene.theme,scene.aspectRatio,scene.header,meter.duration);
      entry.planKaraokeBlocks=()=>karaokeBlockPlan(scene.segments,meter.duration);
      draw(0,meter.levels(0),assets,false,scene.design);
      const config:VideoEncoderConfig={
        codec:'avc1.64002a',width:surface.width,height:surface.height,framerate:fps,
        bitrate:scene.bitrate??16_000_000,hardwareAcceleration:'prefer-hardware',latencyMode:'realtime',
        bitrateMode:'variable',avc:{format:'annexb'},
      };
      if(!(await VideoEncoder.isConfigSupported(config)).supported){
        throw new Error('1080p60 WebCodecs H.264 donanım kodlaması kullanılamıyor.');
      }
      let failure:DOMException|undefined;
      let wakeEncoderWaiter:(()=>void)|undefined;
      let encodedFrames=0;
      let submittedFrames=0;
      const total=Math.ceil(meter.duration*fps);
      const chunks:Uint8Array<ArrayBuffer>[]=[];
      const makeEncoder=()=>{
        encodedFrames=0;
        submittedFrames=0;
        const videoEncoder=new VideoEncoder({
        output:chunk=>{
          encodedFrames++;
          const bytes=new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          chunks.push(bytes);
        },
        error:error=>{failure=error;wakeEncoderWaiter?.();},
        });
        videoEncoder.ondequeue=()=>wakeEncoderWaiter?.();
        videoEncoder.configure(config);
        return videoEncoder;
      };
      entry.encodeKaraokeBatch=async (first,last,final)=>{
        if(first<0||last>total||first>=last)throw new Error('Geçersiz kare aralığı.');
        if(failure)throw failure;
        const videoEncoder=encoder??=makeEncoder();
        for(let index=first;index<last;index++){
          while(videoEncoder.encodeQueueSize>=8){
            if(failure)throw failure;
            await new Promise<void>(resolve=>{wakeEncoderWaiter=resolve;});
            wakeEncoderWaiter=undefined;
          }
          if(failure)throw failure;
          const time=index/fps;
          draw(time,meter.levels(time),assets,false,scene.design);
          const timestamp=Math.round(time*1e6);
          const frame=new VideoFrame(surface,{timestamp,duration:Math.round((index+1)*1e6/fps)-timestamp});
          try{
            videoEncoder.encode(frame,{keyFrame:submittedFrames===0||index%(fps*2)===0});
            submittedFrames++;
          }
          finally{frame.close();}
        }
        if(final){
          await videoEncoder.flush();
          videoEncoder.close();
          encoder=undefined;
          if(encodedFrames!==submittedFrames){
            throw new Error(`WebCodecs eksik kare üretti (${encodedFrames}/${submittedFrames}).`);
          }
        }
        if(failure)throw failure;
        return encodeBatch(chunks.splice(0));
      };
      return meter.duration;
    };
    return()=>{
      if(encoder&&encoder.state!=='closed')encoder.close();
      delete entry.prepareKaraoke;
      delete entry.encodeKaraokeBatch;
      delete entry.planKaraokeBlocks;
    };
  },[]);
  return <canvas ref={canvas} />;
}
