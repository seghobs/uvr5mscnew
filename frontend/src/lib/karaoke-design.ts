export const layerNames = {
  background:'Sahne arka planı', stage:'Söz paneli', progress:'Şarkı ilerlemesi',
  title:'Video başlığı', spectrum:'Ses spektrumu', upcomingCard:'Sıradaki söz kartı',
  upcoming:'Sıradaki söz', phrase:'Satır ilerlemesi', active:'Aktif söz',
  cursor:'Kelime işareti', cue:'Vokal geri sayımı', particles:'Işık parçacıkları',
} as const;

export type LayerId=keyof typeof layerNames;
export const layerOrder=Object.keys(layerNames) as LayerId[];
export const artwork=['background','stage','progress','spectrum','upcoming','phrase'] as const;
export type Artwork=Partial<Record<(typeof artwork)[number],CanvasImageSource>>;
export const layerFonts={auto:'Temanın fontu',manrope:'Manrope',serif:'DM Serif Display',outfit:'Outfit',barlow:'Barlow',playfair:'Playfair Display',oswald:'Oswald',dmSans:'DM Sans',system:'Segoe UI',mono:'Consolas'} as const;
export const layerEffects={none:'Yok',glow:'Işıma',shadow:'Gölge',soft:'Yumuşak',fade:'Açılışta belirme'} as const;
export const cardLayers:LayerId[]=['stage','upcomingCard','progress','spectrum','cue'];
export const cardStyles={theme:'Tema kartı',glass:'Renkli cam',solid:'Opak panel',outline:'Yalnızca çerçeve',bare:'Arka plansız'} as const;
export const cardMotions={none:'Sabit',rise:'Yükselerek açıl',zoom:'Yumuşak yakınlaşma',pulse:'Nabız'} as const;
export type LayerStyle={
  x:number;y:number;scale:number;rotation:number;opacity:number;visible:boolean;
  font:keyof typeof layerFonts; effect:keyof typeof layerEffects; color:string; order:number;
  cardStyle?:keyof typeof cardStyles;cardMotion?:keyof typeof cardMotions;
  radius?:number;border?:number;motionDuration?:number;
};
export type KaraokeDesign=Partial<Record<LayerId,LayerStyle>>;
export const layerDefaults=(id:LayerId):LayerStyle=>({
  x:0,y:0,scale:1,rotation:0,opacity:1,visible:true,font:'auto',effect:'none',color:'',order:layerOrder.indexOf(id),
});

export function upcomingTextBounds(vertical:boolean){
  const width=vertical?1080:1920,side=vertical?68:94,split=vertical?176:214;
  return [side+32+split+18,width-side-52] as const;
}

export function layerBox(id:LayerId,vertical:boolean):[number,number,number,number]{
  const w=vertical?1080:1920,h=vertical?1920:1080,side=vertical?68:94;
  const boxes:Record<LayerId,[number,number,number,number]>={
    background:[0,0,w,h],stage:[side,vertical?746:300,w-2*side,vertical?438:404],
    progress:[91,176,w-182,58],title:[92,34,w-220,136],
    spectrum:[side,vertical?1368:810,w-2*side,vertical?160:128],
    upcomingCard:[side+32,vertical?777:330,w-2*(side+32),vertical?75:79],
    upcoming:[upcomingTextBounds(vertical)[0],vertical?777:330,
      upcomingTextBounds(vertical)[1]-upcomingTextBounds(vertical)[0],vertical?75:79],
    phrase:[vertical?116:180,vertical?1150:674,w-2*(vertical?116:180),12],
    active:[side+38,vertical?930:470,w-2*(side+38),vertical?124:150],
    cursor:[side+38,vertical?1038:592,w-2*(side+38),26],
    cue:[w/2-166,vertical?916:476,332,108],particles:[0,h*.15,w,h*.8],
  };
  return boxes[id];
}

export type LayerHit={id:LayerId;box:[number,number,number,number];matrix:DOMMatrix};

export function pickKaraokeLayer(hits:LayerHit[],x:number,y:number):LayerId|undefined{
  for(let i=hits.length-1;i>=0;i--){
    const hit=hits[i],point=hit.matrix.inverse().transformPoint({x,y});
    const [left,top,w,h]=hit.box;
    if(point.x>=left&&point.y>=top&&point.x<=left+w&&point.y<=top+h)return hit.id;
  }
}
