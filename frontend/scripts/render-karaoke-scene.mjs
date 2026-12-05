import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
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
const hash=data=>createHash('sha256').update(data).digest('hex');
async function readChecked(path){
  if(!path)return null;
  try{
    const record=await readFile(path);
    const data=record.subarray(64);
    return data.length&&hash(data)===record.subarray(0,64).toString('ascii')?data:null;
  }catch{return null;}
}
async function saveChecked(path,data){
  if(!path)return;
  const temporary=`${path}.${randomUUID()}.tmp`;
  try{
    await mkdir(config.blockCache,{recursive:true});
    await writeFile(temporary,Buffer.concat([Buffer.from(hash(data)),data]));
    await rename(temporary,path);
  }catch{
    await rm(temporary,{force:true}).catch(()=>{});
  }
}
try {
  const audio=join(directory,'audio.m4a');
  const cachedAudio=config.blockCache?join(config.blockCache,'audio.bin'):null;
  const prepareAudio=async()=>{
    const found=await readChecked(cachedAudio);
    if(found){
      if(!config.prepareOnly)await writeFile(audio,found);
      return;
    }
    audioEncoder=ffmpeg(['-i',config.audio,'-map','0:a:0','-c:a','aac','-b:a','320k',audio],['ignore','ignore','inherit']);
    await audioEncoder.done;
    if(cachedAudio)await saveChecked(cachedAudio,await readFile(audio));
  };
  const audioReady=prepareAudio();
  audioReady.catch(()=>{});
  let firstPage;
  const getFirstPage=()=>firstPage??=openPage(0);
  const planPath=config.blockCache?join(config.blockCache,`plan-${hash(JSON.stringify(config.scene.segments))}.bin`):null;
  const existingPlan=await readChecked(planPath);
  let plan;
  if(existingPlan){
    try{plan=JSON.parse(existingPlan.toString('utf8'));}catch{}
  }
  if(!plan){
    const page=await getFirstPage();
    plan={frames:page.frames,blocks:await page.evaluate('window.planKaraokeBlocks()')};
    await saveChecked(planPath,Buffer.from(JSON.stringify(plan)));
  }
  const {frames,blocks}=plan;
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
  const paths=[];
  const missing=[];
  let boundary=0;
  for(const [index,block] of blocks.entries()){
    if(block.start!==boundary||block.end<=block.start||block.end>frames||!/^[a-f0-9]{64}$/.test(block.digest)){
      throw new Error('Karaoke kare planı geçersiz.');
    }
    boundary=block.end;
    const filename=join(directory,`block-${index}.h264`);
    paths.push({filename,start:0});
    const cached=config.blockCache?join(config.blockCache,`${block.start}-${block.end}-${block.digest}.bin`):null;
    if(await readChecked(cached)){
      paths[index]={filename:cached,start:64};
      submitted+=block.end-block.start;
      continue;
    }
    missing.push({...block,filename,cached});
  }
  if(boundary!==frames)throw new Error('Karaoke kare planı eksik.');
  console.log((.99*submitted/frames).toFixed(5));
  async function renderMissing(page){
    if(page.frames!==frames)throw new Error('Çizim işlemlerinin ses süreleri eşleşmiyor.');
    while(missing.length){
      const {start,end,filename,cached}=missing.shift();
      await encodeRange(page,start,end,filename);
      if(cached)await saveChecked(cached,await readFile(filename));
    }
  }
  const secondPage=missing.length>=3&&frames>=3600?openPage(1):null;
  await Promise.all([missing.length?getFirstPage().then(renderMissing):null,secondPage?.then(renderMissing),audioReady]);
  if(config.prepareOnly){
    console.log('1.00000');
  }else{
  muxer=ffmpeg([
    '-f','h264','-framerate','60','-i','pipe:0','-i',audio,'-map','0:v','-map','1:a','-c','copy',
    // Each range starts on an IDR frame. Assign one continuous 60 FPS timeline across ranges.
    '-bsf:v','setts=pts=N/(60*TB):dts=N/(60*TB):duration=1/(60*TB)',
    '-movflags','+faststart',config.output,
  ],['pipe','ignore','inherit']);
  async function* orderedVideo(){
    for(const {filename,start} of paths)yield* createReadStream(filename,{start});
  }
  await Promise.all([pipeline(orderedVideo(),muxer.process.stdin),muxer.done]);
  console.log('1.00000');
  }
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
