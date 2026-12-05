import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, open, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';

const config=JSON.parse(await readFile(process.argv[2],'utf8'));
const directory=await mkdtemp(join(tmpdir(),'uvr-karaoke-'));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const browsers=[];
const sockets=[];
function ffmpeg(args,stdio){
  const process=spawn(config.ffmpeg,['-hide_banner','-loglevel','error','-y',...args],{windowsHide:true,stdio});
  const done=new Promise((resolve,reject)=>{
    process.on('error',reject);
    process.on('exit',code=>code===0?resolve():reject(new Error(`FFmpeg çıkış kodu: ${code}`)));
  });
  done.catch(()=>{});
  return {process,done};
}

async function openPage(index){
  const profile=join(directory,`chrome-${index}`);
  const browser=spawn(config.chrome,[
    '--headless=new','--disable-software-rasterizer','--mute-audio','--no-first-run','--disable-background-networking',
    '--disable-extensions','--disable-background-timer-throttling','--remote-debugging-port=0',`--user-data-dir=${profile}`,
    `${config.origin ?? 'http://127.0.0.1:3000'}/karaoke-render`,
  ],{windowsHide:true,stdio:'ignore'});
  browsers.push(browser);
  const browserFailed=new Promise((_,reject)=>{
    browser.on('error',reject);
    browser.on('exit',code=>reject(new Error(`Chrome kapandı (${code}).`)));
  });
  // Prevent an unhandled rejection if cleanup closes Chrome after rendering.
  browserFailed.catch(()=>{});
  let targets;
  for(let attempt=0;attempt<100;attempt++){
    targets=await Promise.race([browserFailed,(async()=>{
      try{
        const [port]=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/);
        const response=await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(1500)});
        return (await response.json()).find(target=>target.type==='page'&&target.url.includes('/karaoke-render'));
      }catch{return undefined;}
    })()]);
    if(targets)break;
    await delay(150);
  }
  if(!targets)throw new Error('Karaoke çizim sayfası açılamadı.');
  const socket=new WebSocket(targets.webSocketDebuggerUrl);
  sockets.push(socket);
  await Promise.race([once(socket,'open'),browserFailed,delay(5000).then(()=>{throw new Error('Çizim bağlantısı zaman aşımına uğradı.');})]);
  const pending=new Map();
  let serial=0;
  let failure;
  const fail=error=>{
    failure??=error;
    for(const handler of pending.values())handler.reject(failure);
  };
  browserFailed.catch(fail);
  socket.addEventListener('close',()=>fail(new Error('Chrome çizim bağlantısı kapandı.')));
  socket.addEventListener('error',()=>fail(new Error('Chrome çizim bağlantısında hata oluştu.')));
  socket.addEventListener('message',event=>{
    const packet=JSON.parse(event.data);
    const handler=pending.get(packet.id);
    if(handler)handler.resolve(packet);
  });
  const evaluate=async expression=>{
    if(failure)throw failure;
    const id=++serial;
    let timeout;
    try{
      const reply=await new Promise((resolve,reject)=>{
          pending.set(id,{resolve,reject});
          timeout=setTimeout(()=>reject(new Error('Karaoke karesi zaman aşımına uğradı.')),60000);
          socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
      });
      if(reply.error||reply.result.exceptionDetails){
        throw new Error(reply.result?.exceptionDetails?.exception?.description||reply.error?.message||'Karaoke çizim hatası.');
      }
      return reply.result.result.value;
    }finally{clearTimeout(timeout);pending.delete(id);}
  };
  for(let attempt=0;attempt<100;attempt++){
    if(await evaluate('typeof window.prepareKaraoke === "function"'))break;
    await delay(150);
  }
  const renderer=await evaluate(`(() => {
    const gl=document.createElement('canvas').getContext('webgl2');
    const info=gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  })()`);
  if(!renderer||/swiftshader|llvmpipe|software|basic render/i.test(renderer)){
    throw new Error('Chrome donanım hızlandırması kullanılamıyor. GPU ile video oluşturulamadı.');
  }
  const duration=await evaluate(`window.prepareKaraoke(${JSON.stringify(config.scene)})`);
  if(!await evaluate('window.encodeKaraokeBatch?.length === 3')){
    throw new Error('WebCodecs çizim sayfası güncel değil. Uygulamayı yeniden başlatın.');
  }
  const frames=Math.ceil(duration*60);
  if(!Number.isFinite(frames)||frames<1)throw new Error('Ses süresi okunamadı.');
  return {frames,evaluate};
}

let audioEncoder,muxer;
try {
  const audio=join(directory,'audio.m4a');
  audioEncoder=ffmpeg(['-i',config.audio,'-map','0:a:0','-c:a','aac','-b:a','320k',audio],['ignore','ignore','inherit']);
  const firstPage=openPage(0);
  // Independent browser processes can rasterize separate portions of the same scene concurrently.
  const secondPage=firstPage.then(page=>page.frames>=3600?openPage(1):null);
  secondPage.catch(()=>{});
  const first=await firstPage;
  const frames=first.frames;
  const boundary=frames>=3600?Math.floor(frames/240)*120:frames;
  let submitted=0;
  async function encodeRange(page,start,stop,filename){
    const output=await open(filename,'w');
    try{
      for(let frame=start;frame<stop;frame+=120){
        const end=Math.min(frame+120,stop);
        const data=Buffer.from(await page.evaluate(`window.encodeKaraokeBatch(${frame},${end},${end===stop})`),'base64');
        if(data.length)await output.writeFile(data);
        submitted+=end-frame;
        console.log((.99*submitted/frames).toFixed(5));
      }
    }finally{await output.close();}
    return filename;
  }
  const firstFile=encodeRange(first,0,boundary,join(directory,'first.h264'));
  const secondFile=secondPage.then(page=>{
    if(!page)return null;
    if(page.frames!==frames)throw new Error('Çizim işlemlerinin ses süreleri eşleşmiyor.');
    return encodeRange(page,boundary,frames,join(directory,'second.h264'));
  });
  const [firstPath,secondPath]=await Promise.all([firstFile,secondFile,audioEncoder.done]);
  muxer=ffmpeg([
    '-f','h264','-framerate','60','-i','pipe:0','-i',audio,'-map','0:v','-map','1:a','-c','copy',
    // Each range starts on an IDR frame. Assign one continuous 60 FPS timeline across ranges.
    '-bsf:v','setts=pts=N/(60*TB):dts=N/(60*TB):duration=1/(60*TB)',
    '-movflags','+faststart',config.output,
  ],['pipe','ignore','inherit']);
  async function* orderedVideo(){
    yield* createReadStream(firstPath);
    if(secondPath)yield* createReadStream(secondPath);
  }
  await Promise.all([pipeline(orderedVideo(),muxer.process.stdin),muxer.done]);
  console.log('1.00000');
}finally{
  for(const socket of sockets)socket.close();
  for(const worker of [audioEncoder,muxer])if(worker?.process.exitCode===null)worker.process.kill();
  await Promise.all(browsers.map(async browser=>{
    if(browser.exitCode!==null)return;
    const exited=once(browser,'exit');
    browser.kill();
    await Promise.race([exited,delay(2000)]).catch(()=>{});
  }));
  await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:250}).catch(()=>{});
}
