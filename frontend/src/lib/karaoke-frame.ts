import {artwork,cardLayers,layerDefaults,layerBox,layerOrder,upcomingTextBounds,type Artwork,type KaraokeDesign,type LayerHit,type LayerId} from './karaoke-design';
import type {LyricSegment} from './types';
import {videoSegments,wordFillWithNeighbors,soloWindows,rowMotion,rowPose,rowHandoffStart,rowHandoffProgress,isInstrumentalText} from './karaoke-timing';

export const karaokeBackgroundUrl=(theme:string,aspectRatio:string,layer='all')=>
  `/api/karaoke/background?v=15&layer=${layer}&theme=${encodeURIComponent(theme)}&vertical=${aspectRatio==='9:16'}`;

export async function loadKaraokeArtwork(theme:string,aspectRatio:string):Promise<Artwork> {
  const entries=await Promise.all(artwork.map(async layer=>{
    const image=new Image();
    image.src=karaokeBackgroundUrl(theme,aspectRatio,layer);
    await image.decode();
    return [layer,image] as const;
  }));
  return Object.fromEntries(entries);
}

const lyricFont='Manrope Karaoke, Segoe UI, sans-serif';
let fontLoad:Promise<unknown>|undefined;

export function loadKaraokeFonts() {
  fontLoad??=Promise.allSettled([
    ['Manrope Karaoke','Manrope-ExtraBold.ttf'],
    ['Karaoke Display','DMSerifDisplay-Regular.ttf'],
    ['Outfit','Outfit.ttf','100 900'],
    ['Barlow','Barlow-Bold.ttf'],
    ['Playfair Display','PlayfairDisplay.ttf','400 900'],
    ['Oswald','Oswald.ttf','200 700'],
    ['DM Sans','DMSans.ttf','100 1000'],
  ].map(async ([name,file,weight])=>{
    const font=await new FontFace(name,`url(/karaoke-fonts/${file})`,weight?{weight}:undefined).load();
    document.fonts.add(font);
  }));
  return fontLoad;
}

function karaokeTimeline(segments:LyricSegment[],duration:number) {
  const rows=videoSegments(segments);
  const source=rows.filter(s=>s.text.trim()).sort((a,b)=>a.start-b.start);
  const schedule=source.map((row,i)=>({
    row,previousStart:source[i-1]?.start??0,
    handoffStart:rowHandoffStart(row.start,source[i-1]?.start),
    motion:rowMotion(row,i===source.length-1,source[i+1]?.start,source[i-1]?.end),
  }));
  const solos=soloWindows(rows,duration);
  const at=(time:number,poster=false)=>{
    const visible=schedule.filter(s=>time>=s.row.start).map(s=>({...s,pose:rowPose(s.row,s.motion,time)})).filter(s=>s.pose!==null);
    const upcomingIndex=schedule.findIndex((s,i)=>!isInstrumentalText(s.row.text)&&
      (poster||(s.row.start>time&&(i===0||schedule[i-1].row.start<=time))));
    return {visible,upcomingIndex,solo:!visible.length&&solos.some(([start,end])=>time>=start&&time<end)};
  };
  return {schedule,at};
}

export async function karaokeBlockPlan(segments:LyricSegment[],duration:number) {
  const {schedule,at}=karaokeTimeline(segments,duration);
  const signatures=schedule.map(item=>JSON.stringify(item));
  const rows=new Map(schedule.map((item,index)=>[item.row,index]));
  const frames=Math.ceil(duration*60);
  const blocks=[];
  for(let start=0;start<frames;start+=240){
    const end=Math.min(start+240,frames);
    const dependencies=[];
    let previous='';
    for(let frame=start;frame<end;frame++){
      const {visible,upcomingIndex,solo}=at(frame/60);
      const visual=JSON.stringify([
        visible.map(item=>signatures[rows.get(item.row)!]),
        signatures[upcomingIndex],signatures[upcomingIndex-1],solo,
      ]);
      if(visual!==previous){dependencies.push([frame,visual]);previous=visual;}
    }
    const bytes=new TextEncoder().encode(JSON.stringify(dependencies));
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    blocks.push({start,end,digest:Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('')});
  }
  return blocks;
}

export function createKaraokeFrameRenderer(canvas:HTMLCanvasElement,segments:LyricSegment[],theme:string,aspectRatio:string,header:string,duration:number) {
  const {schedule,at}=karaokeTimeline(segments,duration);
  const layouts=new Map<LyricSegment,{pieces:string[];widths:number[];wordWidths:number[];total:number;signature:string;colored:HTMLCanvasElement;mask:HTMLCanvasElement;output:HTMLCanvasElement}>();
  const activeCanvas=document.createElement('canvas');
  const tintedArtwork=new Map<(typeof artwork)[number],{image:CanvasImageSource;color:string;canvas:HTMLCanvasElement}>();
  return (time:number,levels:number[]|null,images:Artwork,poster=false,design:KaraokeDesign={},
    motionPreview?:{id:LayerId;elapsed:number})=>{
    const el=canvas;let c=el.getContext('2d')!;
    const vertical=aspectRatio==='9:16',width=vertical?1080:1920,height=vertical?1920:1080;
    if(el.width!==width||el.height!==height){el.width=width;el.height=height;}
    const palette:Record<string,[string,string]>={gold:['#070A12','#ffd700'],neon:['#060914','#00ffff'],cyberpunk:['#090514','#ef46d9'],emerald:['#040D0A','#34d399']};
    const [bg,accent]=palette[theme]||palette.gold;
    c.fillStyle=bg;c.fillRect(0,0,width,height);
    const paints:Partial<Record<LayerId,()=>void>>={};
    const hitBoxes:Partial<Record<LayerId,LayerHit['box']>>={};
    const hits:LayerHit[]=[];
    const paint=(id:LayerId,draw:()=>void)=>{paints[id]=draw;};
    const drawArtwork=(id:(typeof artwork)[number],layer:LayerId=id)=>{
      const image=images[id];
      if(!image)return;
      const tint=design[layer]?.color;
      if(!tint){c.drawImage(image,0,0,width,height);return;}
      let cached=tintedArtwork.get(id);
      if(!cached||cached.color!==tint||cached.image!==image){
        const canvas=document.createElement('canvas');
        canvas.width=width;canvas.height=height;
        const ink=canvas.getContext('2d')!;
        ink.drawImage(image,0,0,width,height);
        ink.globalCompositeOperation='source-atop';
        ink.globalAlpha=.28;ink.fillStyle=tint;ink.fillRect(0,0,width,height);
        cached={image,color:tint,canvas};tintedArtwork.set(id,cached);
      }
      c.drawImage(cached.canvas,0,0);
    };
    const layerColor=(id:LayerId)=>design[id]?.color||accent;
    const family=(id:LayerId,fallback=lyricFont)=>({
      auto:fallback,manrope:lyricFont,serif:'Karaoke Display, Georgia, serif',system:'Segoe UI, sans-serif',mono:'Consolas, monospace',
      outfit:'Outfit, sans-serif',barlow:'Barlow, sans-serif',playfair:'Playfair Display, Georgia, serif',
      oswald:'Oswald, sans-serif',dmSans:'DM Sans, sans-serif',
    })[design[id]?.font??'auto'];
    const panel=(id:LayerId,x:number,y:number,w:number,h:number,radius:number,fallback?:()=>void)=>{
      const style=design[id],preset=style?.cardStyle??'theme';
      if(preset==='bare')return;
      if(preset==='theme'&&style?.radius==null&&style?.border==null&&fallback){fallback();return;}
      const color=layerColor(id);
      const fill=preset==='glass'?color+'38':preset==='solid'?color+'d9':preset==='outline'?null:'#161923';
      c.save();c.beginPath();c.roundRect(x,y,w,h,Math.min(style?.radius??radius,w/2,h/2));
      if(fill){c.fillStyle=fill;c.fill();}
      const border=style?.border??2;
      if(border>0){c.lineWidth=border;c.strokeStyle=color;c.stroke();}
      c.restore();
    };
    const cardArtwork=(id:'stage'|'progress'|'spectrum'|'upcomingCard')=>{
      const [x,y,w,h]=layerBox(id,vertical);
      const asset=id==='upcomingCard'?'upcoming':id;
      const style=design[id];
      if(id==='upcomingCard'&&((style?.cardStyle??'theme')!=='theme'||style?.radius!=null||style?.border!=null)){
        const top=vertical?777:330,bottom=vertical?852:409;
        panel(id,x,top,w,bottom-top,20);
        c.font=`${vertical?21:24}px ${lyricFont}`;c.textAlign='center';c.textBaseline='middle';
        c.fillStyle=layerColor(id);c.fillText('SIRADAKİ',x+(vertical?88:107),(top+bottom)/2);
        return;
      }
      panel(id,x,y,w,h,id==='stage'?42:24,()=>drawArtwork(asset,id));
    };
    paint('background',()=>drawArtwork('background'));
    paint('stage',()=>cardArtwork('stage'));
    const [upcomingLeft,upcomingRight]=upcomingTextBounds(vertical);
    const upcomingX=(upcomingLeft+upcomingRight)/2,upcomingWidth=upcomingRight-upcomingLeft;
    const side=vertical?68:94,activeWidth=width-2*(side+38);
    const text=(value:string,y:number,size:number,fill:string,bold=true,maxWidth=activeWidth)=>{
      c.font=`${size}px ${bold?family('active'):'Segoe UI'}`;c.textAlign='center';c.textBaseline='bottom';c.lineWidth=1;c.strokeStyle='#000';c.fillStyle=fill;
      const w=Math.min(maxWidth,c.measureText(value).width);
      hitBoxes.active=[width/2-w/2-8,y-size-5,w+16,size+13];
      c.strokeText(value,width/2,y,maxWidth);c.fillText(value,width/2,y,maxWidth);
    };
    if(header)paint('title',()=>{
      const color=layerColor('title');
      const [heading,...notes]=header.split(' • ');
      const [first,...song]=heading.split(' - ');
      const detail=[song.length?first:'',...notes].filter(Boolean).join(' · ').toLocaleUpperCase('tr');
      const clock=poster?1000:Math.max(0,time)*1000;
      const progress=(start:number,end:number)=>Math.max(0,Math.min(1,(clock-start)/(end-start)));
      c.textAlign='left';c.textBaseline='top';c.fillStyle=color;
      c.fillRect(92,61,6,88*progress(0,420)**.55);
      const reveal=(value:string,y:number,delay:number,end:number,rise:number)=>{
        const p=progress(delay,end);
        c.save();c.globalAlpha*=progress(delay,delay+220);
        c.beginPath();c.rect(116,34,(Math.min(width-250,c.measureText(value).width)+11)*p**.65,138);c.clip();
        c.fillText(value,117,y+rise*(1-p),width-250);c.restore();
      };
      c.font=`23px ${family('title')}`;if(detail)reveal(detail,44,85,570,11);
      c.font=`${vertical?65:76}px ${family('title','Karaoke Display, Georgia, serif')}`;
      const name=song.length?song.join(' - '):first;
      hitBoxes.title=[87,34,Math.min(width-220,c.measureText(name).width+50),136];
      c.fillStyle=design.title?.color||'#eff3f6';reveal(name,detail?76:66,140,920,25);
    });
    paint('spectrum',()=>{
    cardArtwork('spectrum');
    const color=layerColor('spectrum');
    c.save();c.shadowBlur=16;c.shadowColor=color;
    if(levels){
      const w=vertical?840:1600,x=(width-w)/2,bottom=vertical?1504:914,maxHeight=vertical?112:80;
      const bars=80,step=w/bars;
      c.beginPath();
      for(let i=0;i<bars;i++){
        const h=Math.max(2,maxHeight*levels[i]);c.rect(x+i*step,bottom-h,step-4,h);
      }
      c.fillStyle=color;
      c.fill();
    }
    c.restore();
    });
    paint('progress',()=>{
    cardArtwork('progress');
    if(design.progress?.cardStyle&&design.progress.cardStyle!=='theme'||design.progress?.radius!=null||design.progress?.border!=null){
      c.fillStyle='#6f7485';c.fillRect(110,202,width-368,6);
    }
    const color=layerColor('progress');
    const total=duration;
    if(Number.isFinite(total)&&total>0){
      const fraction=Math.max(0,Math.min(1,time/total)),right=width-258;
      c.save();c.strokeStyle=color;c.lineWidth=6;c.lineCap='round';
      if(fraction>0){c.beginPath();c.moveTo(110,205);c.lineTo(110+(right-110)*fraction,205);c.stroke();}
      const remaining=Math.ceil(Math.max(0,total-time));
      c.font=`20px ${family('progress','Segoe UI')}`;c.textAlign='left';c.textBaseline='middle';c.fillStyle='#c4c8cd';
      c.fillText(`${Math.floor(remaining/60).toString().padStart(2,'0')}:${(remaining%60).toString().padStart(2,'0')} KALDI`,right+24,205);c.restore();
    }
    });
    paint('particles',()=>{
    const opacity=c.globalAlpha;
    const glintX=width*(.57+.14*Math.sin(time*.23)),glintY=height*(.08+.045*Math.cos(time*.27));
    const radius=width*(vertical?.23:.16);
    const glint=c.createRadialGradient(glintX,glintY,0,glintX,glintY,radius);
    glint.addColorStop(0,layerColor('particles')+'19');glint.addColorStop(1,layerColor('particles')+'00');
    c.save();c.fillStyle=glint;c.fillRect(0,0,width,vertical?380:174);c.restore();
    for(let i=0;i<14;i++){const elapsed=time-i*.65;if(elapsed<0)continue;const phase=(elapsed%12)/12;const x=i%2===0?24+(i*13)%32:width-24-(i*13)%32;c.fillStyle=design.particles?.color||'#bbccdd';c.globalAlpha=opacity*.43*Math.min(1,phase*6,(1-phase)*6);c.fillRect(x+phase*12,(height-70)+(170-height+70)*phase,3,3);}
    });
    const {visible,upcomingIndex,solo}=at(time,poster);
    const upcoming=schedule[upcomingIndex];
    if(upcoming)paint('upcomingCard',()=>cardArtwork('upcomingCard'));
    const travel=upcoming&&!poster&&time>=upcoming.handoffStart
      ?rowHandoffProgress(upcoming.row.start,upcoming.previousStart,time):null;
    const baseline=vertical?1038:592,size=vertical?82:104,upcomingBaseline=vertical?830:390;
    paint('phrase',()=>{
      drawArtwork('phrase');
      const audible=visible.find(({row})=>!isInstrumentalText(row.text)&&time>=row.start&&time<row.end);
      if(audible?.row.words?.some(word=>!word.needs_review&&word.timing_source!=='estimated')){
        const inset=vertical?116:180;
        c.fillStyle=layerColor('phrase');
        c.fillRect(inset,vertical?1150:674,(width-2*inset)*(time-audible.row.start)/(audible.row.end-audible.row.start),4);
      }
    });
    paint('active',()=>{
    const color=layerColor('active');
    for(const active of visible){
      if(isInstrumentalText(active.row.text)){
        if(time>=active.row.start&&(!upcoming||upcoming.row.start-time>3))
          text('Enstrümantal ara',baseline,44,'#d0c4ed',false);
        continue;
      }
      const pose=active.pose!;
      const repeated=upcoming?.row.text.trim().toLocaleLowerCase()===active.row.text.trim().toLocaleLowerCase();
      const outgoing=travel===null?0:repeated?Math.min(1,travel*2.8):Math.max(0,(travel-.58)/.42);
      const y=baseline+Math.max(pose.offset,outgoing*.64)*(vertical?88:66);
      c.save();c.globalAlpha=pose.opacity*(1-outgoing);
      const row=active.row;const words=row.words||[];
      if(!words.length)text(row.text,y,size,'white');
      if(words.length){
        c.font=`${size}px ${family('active')}`;
        c.textBaseline='bottom';
        const signature=c.font+color;
        let layout=layouts.get(row);
        if(!layout||layout.signature!==signature){
          const pieces=words.map((w,i)=>w.word+(i<words.length-1?' ':'')),widths=pieces.map(p=>c.measureText(p).width),total=widths.reduce((a,b)=>a+b,0);
          const make=()=>{const layer=document.createElement('canvas');layer.width=Math.ceil(total)+2;layer.height=size+20;return layer;};
          const colored=make(),mask=make(),output=make(),ink=colored.getContext('2d')!;
          const palettes:Record<string,[string,string]>={gold:['#c97700','#fff6a3'],neon:['#008db9','#b7fbff'],cyberpunk:['#931a98','#ffc1f2'],emerald:['#00804b','#b4ffd3']};
          const [dark,light]=design.active?.color?[color,'#ffffff']:palettes[theme]||palettes.gold;
          ink.font=c.font;ink.textBaseline='bottom';const metrics=ink.measureText(pieces.join(''));
          const gradient=ink.createLinearGradient(0,size+10-metrics.actualBoundingBoxAscent,0,size+10+metrics.actualBoundingBoxDescent);gradient.addColorStop(0,light);gradient.addColorStop(1,dark);
          ink.fillStyle=gradient;ink.fillText(pieces.join(''),0,size+10);
          layout={signature,pieces,widths,wordWidths:words.map(w=>c.measureText(w.word).width),total,colored,mask,output};layouts.set(row,layout);
        }
        const {pieces,widths,total,wordWidths,colored,mask,output}=layout;
        const alpha=mask.getContext('2d')!,ink=output.getContext('2d')!;alpha.clearRect(0,0,mask.width,mask.height);
        let x=0;
        words.forEach((word,i)=>{
          const fraction=wordFillWithNeighbors(word,time,words[i-1],words[i+1]);
          if(fraction>0){
            const wordWidth=wordWidths[i],feather=Math.min(48/Math.max(wordWidth,1),.35)*2*Math.min(fraction,1-fraction);
            const sweep=alpha.createLinearGradient(x,0,x+wordWidth,0);
            sweep.addColorStop(0,'white');sweep.addColorStop(Math.max(0,fraction-feather/2),'white');
            sweep.addColorStop(Math.min(1,fraction+feather/2),fraction>=1?'white':'transparent');sweep.addColorStop(1,fraction>=1?'white':'transparent');
            alpha.fillStyle=sweep;alpha.fillRect(x,0,wordWidth,mask.height);
          }
          x+=widths[i];
        });
        ink.clearRect(0,0,output.width,output.height);ink.drawImage(colored,0,0);ink.globalCompositeOperation='destination-in';ink.drawImage(mask,0,0);ink.globalCompositeOperation='source-over';
        const fit=Math.min(1,activeWidth/total);
        const inkWidth=fit*pose.scale*total;
        hitBoxes.active=[width/2-inkWidth/2-8,y-size*pose.scale-6,inkWidth+16,size*pose.scale+16];
        c.save();c.translate(width/2,y);c.scale(fit*pose.scale,pose.scale);c.translate(-total/2,0);c.textAlign='left';
        x=0;pieces.forEach((piece,i)=>{c.fillStyle='#dce2e9';c.strokeText(piece,x,0);c.fillText(piece,x,0);x+=widths[i];});
        c.drawImage(output,0,-size-10);
        c.restore();
        const index=words.findIndex(word=>time>=word.start&&time<word.end&&!word.needs_review&&word.timing_source!=='estimated');
        if(index>=0){
          paint('cursor',()=>{
          c.globalAlpha*=pose.opacity*(1-outgoing);
          const word=words[index], fraction=(time-word.start)/(word.end-word.start);
          const offset=widths.slice(0,index).reduce((sum,w)=>sum+w,0)+wordWidths[index]*fraction;
          const cursor=width/2+(offset-total/2)*fit*pose.scale;
          hitBoxes.cursor=[cursor-11,y+2,22,17];
          c.beginPath();c.moveTo(cursor-7,y+10);c.lineTo(cursor,y+5);c.lineTo(cursor+7,y+10);
          c.lineTo(cursor,y+15);c.closePath();c.fillStyle=layerColor('cursor');c.fill();
          });
        }
      }
      c.restore();
    }
    if(solo)text('Solo...',baseline,44,'#d0c4ed',false);
    });
    if(upcoming){
      if(travel===null)
      paint('upcoming',()=>{
      const upper=upcomingBaseline;
      const upcomingAge=poster?1:time-(schedule[upcomingIndex-1]?.row.start??0);
      c.save();c.globalAlpha*=poster?1:Math.min(1,upcomingAge/.15);
      c.font=`${vertical?46:52}px ${family('upcoming')}`;
      c.textAlign='center';c.textBaseline='alphabetic';c.fillStyle=design.upcoming?.color||'#f5f6fb';
      const ink=c.measureText(upcoming.row.text);
      const center=vertical?(777+852)/2:(330+409)/2;
      const inkBaseline=center+(ink.actualBoundingBoxAscent-ink.actualBoundingBoxDescent)/2
        -8*Math.max(0,1-upcomingAge/.2);
      c.fillText(upcoming.row.text,upcomingX,inkBaseline,upcomingWidth);
      const w=Math.min(upcomingWidth,ink.width);
      hitBoxes.upcoming=[upcomingX-w/2-6,inkBaseline-ink.actualBoundingBoxAscent-5,w+12,ink.actualBoundingBoxAscent+ink.actualBoundingBoxDescent+10];
      c.restore();
      });
      paint('cue',()=>{
      const upper=upcomingBaseline,color=layerColor('cue');
      const remaining=upcoming.row.start-time;
      const previous=schedule[upcomingIndex-1]?.row;
      const cueStart=Math.max(upcoming.row.start-3,previous?(isInstrumentalText(previous.text)?previous.start:previous.end):0);
      if(!poster&&travel===null&&time>=cueStart){
        const elapsed=time-cueStart,left=width/2-166,top=upper+86;
        const fade=Math.min(1,elapsed/.14,(upcoming.handoffStart-time)/.12);
        const lift=12*Math.max(0,1-elapsed/.18);
        const opacity=c.globalAlpha;
        c.save();c.globalAlpha=opacity*fade;
        hitBoxes.cue=[left,top+lift,332,108];
        panel('cue',left,top+lift,332,108,20,()=>{
          c.beginPath();c.roundRect(left,top+lift,332,108,20);
          c.fillStyle='#171a22';c.fill();c.strokeStyle=color;c.lineWidth=1;c.stroke();
        });
        c.textAlign='left';c.textBaseline='middle';c.font=`23px ${family('cue')}`;
        c.fillStyle='#e8eef3';c.fillText('VOKAL GİRİŞİ',left+96,top+35+lift);
        const seconds=Math.ceil(remaining);
        const tick=time-Math.max(cueStart,upcoming.row.start-seconds);
        const pulse=Math.max(0,1-tick/.18);
        c.textAlign='center';c.font=`${59*(1+.12*pulse)}px ${family('cue')}`;c.fillStyle=color;
        c.globalAlpha=opacity*Math.min(fade,tick/.07,(remaining-seconds+1)/.08);
        c.fillText(String(seconds).padStart(2,'0'),left+48,top+54+9*pulse);
        const filled=206*(1-remaining/3);
        for(let index=0;index<3;index++){
          const x=left+96+index*72;
          c.globalAlpha=opacity*fade*.37;c.fillRect(x,top+70,62,5);
          c.globalAlpha=opacity*fade;c.fillRect(x,top+70,Math.max(0,Math.min(62,filled-index*72)),5);
        }
        c.restore();
      }
      });
    }
    // Resolve lyrics before compositing the independent word marker.
    const active=paints.active;
    if(active){
      const target=activeCanvas;
      if(target.width!==width||target.height!==height){target.width=width;target.height=height;}
      const original=c;
      c=target.getContext('2d')!;
      c.clearRect(0,0,width,height);
      active();
      c=original;
      paints.active=()=>c.drawImage(target,0,0);
    }
    for(const id of [...layerOrder].sort((a,b)=>(design[a]?.order??layerDefaults(a).order)-(design[b]?.order??layerDefaults(b).order))){
      const style=design[id]??layerDefaults(id);
      if(!style.visible||style.opacity===0||!paints[id])continue;
      const [x,y,w,h]=layerBox(id,vertical),cx=x+w/2,cy=y+h/2;
      const cardClock=id==='stage'?(visible[0]?.row.start??0)
        :id==='upcomingCard'?(schedule[upcomingIndex-1]?.row.start??0)
        :id==='cue'&&upcoming?upcoming.row.start-3:0;
      const motion=cardLayers.includes(id)?style.cardMotion:undefined;
      const previewElapsed=motionPreview?.id===id?motionPreview.elapsed:undefined;
      const p=poster&&previewElapsed===undefined?1:Math.max(0,Math.min(1,(previewElapsed??time-cardClock)/(style.motionDuration??.55)));
      const ease=1-(1-p)**3;
      const lift=motion==='rise'?22*(1-ease):0;
      const zoom=motion==='zoom'?1-.09*(1-ease):motion==='pulse'?1+.045*Math.sin(p*Math.PI):1;
      const cardAlpha=(motion==='rise'||motion==='zoom')?.25+.75*ease:1;
      c.save();c.translate(cx+style.x*width/100,cy+style.y*height/100);
      c.translate(0,lift);c.rotate(style.rotation*Math.PI/180);c.scale(style.scale*zoom,style.scale*zoom);c.translate(-cx,-cy);
      const fade=style.effect==='fade'&&!poster?Math.min(1,time/.65):1;
      c.globalAlpha=style.opacity*fade*cardAlpha;
      if(style.effect==='glow')c.filter='drop-shadow(0 0 12px '+layerColor(id)+')';
      if(style.effect==='shadow')c.filter='drop-shadow(8px 10px 8px #000)';
      if(style.effect==='soft')c.filter='blur(2px)';
      const matrix=c.getTransform();
      paints[id]!();
      const bounds=hitBoxes[id];
      if(id!=='particles'&&(bounds||!['active','cue','upcoming','cursor','title'].includes(id))&&
        !(style.cardStyle==='bare'&&(id==='stage'||id==='upcomingCard'))){
        hits.push({id,box:bounds??[x,y,w,h],matrix});
      }
      c.restore();
    }
    if(upcoming&&travel!==null){
      const from=design.upcoming??layerDefaults('upcoming'),to=design.active??layerDefaults('active');
      const startSize=vertical?46:52;
      const mix=(a:number,b:number)=>a+(b-a)*travel;
      const startFont=family('upcoming'),endFont=family('active');
      const value=upcoming.row.text,center=vertical?(777+852)/2:(330+409)/2;
      c.save();c.textAlign='center';c.textBaseline='bottom';
      c.font=`${startSize}px ${startFont}`;
      const ink=c.measureText(value);
      const startBaseline=center+(ink.actualBoundingBoxAscent-ink.actualBoundingBoxDescent)/2;
      const centerOf=(id:LayerId,x:number,y:number,style:typeof from)=>{
        const [left,top,w,h]=layerBox(id,vertical),cx=left+w/2,cy=top+h/2;
        const dx=(x-cx)*style.scale,dy=(y-cy)*style.scale,angle=style.rotation*Math.PI/180;
        return [cx+style.x*width/100+dx*Math.cos(angle)-dy*Math.sin(angle),
                cy+style.y*height/100+dx*Math.sin(angle)+dy*Math.cos(angle)];
      };
      const [sx,sy]=centerOf('upcoming',upcomingX,startBaseline,from);
      const [ex,ey]=centerOf('active',width/2,baseline,to);
      const scale=mix(from.scale,to.scale);
      c.translate(mix(sx,ex),mix(sy,ey));c.rotate(mix(from.rotation,to.rotation)*Math.PI/180);
      const fontSize=mix(startSize,size)*scale,maxWidth=mix(upcomingWidth,activeWidth)*scale;
      const paintText=(font:string,opacity:number,color:string)=>{
        c.globalAlpha=opacity;c.font=`${fontSize}px ${font}`;c.fillStyle=color;c.fillText(value,0,0,maxWidth);
      };
      const oldAlpha=from.visible?from.opacity:0,newAlpha=to.visible?to.opacity:0;
      if(startFont===endFont&&!from.color){
        paintText(endFont,mix(oldAlpha,newAlpha),'#dce2e9');
      }else{
        paintText(startFont,oldAlpha*(1-travel),from.color||'#f5f6fb');
        paintText(endFont,newAlpha*travel,'#dce2e9');
      }
      if(oldAlpha||newAlpha){
        const w=Math.min(c.measureText(value).width,maxWidth);
        hits.push({id:'active',box:[-w/2-8,-fontSize-6,w+16,fontSize+14],matrix:c.getTransform()});
      }
      c.restore();
    }
    return hits;
  };
}
