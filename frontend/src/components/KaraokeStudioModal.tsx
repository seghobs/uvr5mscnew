'use client';
import YoutubePublish,{YoutubeHistory} from './YoutubePublish';
import {backendFetch} from '@/lib/backend-fetch';

type SavedRender = {file:string;artist:string;title:string;size:number;modified:number;matched:boolean;
  width?:number;height?:number;fps?:number;seconds?:number};

import {stopStudioPlayback, useStudioPlaybackStop} from '@/lib/studio-playback';
import { EditHistory, protectLockedRows, segmentSignature } from '@/lib/edit-history';
import { registerProjectFlusher, projectStorage, flushProjects } from '@/lib/project-storage';

import {StudioSelect} from './StudioSelect';
import {KaraokeListeningReview} from './KaraokeListeningReview';
import {approveListeningReview} from '@/lib/listening-review';
import {parseSongMetadata} from '@/lib/song-metadata';
import {updateLyricInput} from '@/lib/lyric-input';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {KaraokeVideoPreview} from './KaraokeVideoPreview';
import {KaraokeLayers} from './KaraokeLayers';
import {layerDefaults,type KaraokeDesign,type LayerId,type LayerStyle} from '@/lib/karaoke-design';
import {VideoCoverPicker} from './VideoCoverPicker';
import { KaraokeToolPopover } from './KaraokeToolPopover';
import {
  Video,
  X,
  Download,
  Loader2,
  Sparkles,
  Smartphone,
  Monitor,
  CheckCircle2,
  Play,
  Pause,
  Plus,
  Trash2,
  Mic2,
  Music,
  Palette,
  Edit3,
  Database,
  RotateCcw,
  FastForward,
  Repeat,
  Radio,
  Undo2,
  ArrowRight,
  FolderUp,
  FolderDown,
  ChevronDown,
  FileCode,
  Crown,
  ClipboardPaste,
  Zap,
  Check,
  Globe,
  Languages,
  Type,
  Sliders,
  Wand2,
} from 'lucide-react';
import { Language, LyricSegment } from '@/lib/types';
import { getTranslation } from '@/lib/translations';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { preferLyricDraft, applyEditedWordTimes, instrumentalTiming, preserveWords, reconcileWords, uppercaseLyric, uppercaseLyrics, videoSegments, timingIssues, renderTimingIssues, timingIssueTarget, wordFillWithNeighbors, serializeProject, importProject, enqueueLyricsSave, rowPlaybackRange, repairTiming, TimedWord } from '@/lib/karaoke-timing';
import LyricsReferenceModal from './LyricsReferenceModal';
import LyricsCatalogSearch,{names as lyricNames} from './LyricsCatalogSearch';
import type {SmartReport} from '@/lib/api';
import { WordPlayer, checkWordInterval } from '@/lib/word-player';
import { AudioPassageEditor } from './AudioPassageEditor';
import { fitPassageRow } from '@/lib/audio-passages';
import { fullyBound, isSpokenToken, isInstrumentalRow, prepareBindingRows, smartBindRow } from '@/lib/smart-passage-binding';
import {validateSuppliedResult,restoreArchivedRepeats} from '@/lib/supplied-alignment';
import {recordLiveRow, clearLiveTimings, clearRowTimings} from '@/lib/live-sync';
import { preservePassages, poolKey, validRange, clearRowPassages } from '@/lib/audio-passages';

interface KaraokeStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  instStem: string;
  vocalStem?: string;
  lang: Language;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, message?: string, duration?: number) => void;
}

const WHISPER_LANGUAGES = [
  { code: 'auto', name: 'Otomatik Algıla (Auto Detect)', native: 'Auto', flag: '🌐', popular: true },
  { code: 'tr', name: 'Türkçe', native: 'Türkçe', flag: '🇹🇷', popular: true },
  { code: 'en', name: 'İngilizce (English)', native: 'English', flag: '🇬🇧', popular: true },
  { code: 'ko', name: 'Korece (Korean)', native: '한국어', flag: '🇰🇷', popular: true },
  { code: 'ja', name: 'Japonca (Japanese)', native: '日本語', flag: '🇯🇵', popular: true },
  { code: 'es', name: 'İspanyolca (Spanish)', native: 'Español', flag: '🇪🇸', popular: true },
  { code: 'fr', name: 'Fransızca (French)', native: 'Français', flag: '🇫🇷', popular: true },
  { code: 'de', name: 'Almanca (German)', native: 'Deutsch', flag: '🇩🇪', popular: true },
  { code: 'ar', name: 'Arapça (Arabic)', native: 'العربية', flag: '🇸🇦', popular: true },
  { code: 'ru', name: 'Rusça (Russian)', native: 'Русский', flag: '🇷🇺', popular: true },
  { code: 'it', name: 'İtalyanca (Italian)', native: 'Italiano', flag: '🇮🇹', popular: true },
  { code: 'pt', name: 'Portekizce (Portuguese)', native: 'Português', flag: '🇵🇹', popular: true },
  { code: 'zh', name: 'Çince (Chinese)', native: '中文', flag: '🇨🇳', popular: true },
  { code: 'az', name: 'Azerbaycan Türkçesi', native: 'Azərbaycan', flag: '🇦🇿', popular: true },
  { code: 'hi', name: 'Hintçe (Hindi)', native: 'हिन्दी', flag: '🇮🇳', popular: true },
  { code: 'fa', name: 'Farsça (Persian)', native: 'فارسی', flag: '🇮🇷', popular: true },
  { code: 'el', name: 'Yunanca (Greek)', native: 'Ελληνικά', flag: '🇬🇷', popular: false },
  { code: 'nl', name: 'Felemenkçe (Dutch)', native: 'Nederlands', flag: '🇳🇱', popular: false },
  { code: 'sv', name: 'İsveççe (Swedish)', native: 'Svenska', flag: '🇸🇪', popular: false },
  { code: 'pl', name: 'Lehçe (Polish)', native: 'Polski', flag: '🇵🇱', popular: false },
  { code: 'uk', name: 'Ukraynaca (Ukrainian)', native: 'Українська', flag: '🇺🇦', popular: false },
  { code: 'ro', name: 'Romence (Romanian)', native: 'Română', flag: '🇷🇴', popular: false },
  { code: 'hu', name: 'Macarca (Hungarian)', native: 'Magyar', flag: '🇭🇺', popular: false },
  { code: 'cs', name: 'Çekçe (Czech)', native: 'Čeština', flag: '🇨🇿', popular: false },
  { code: 'he', name: 'İbranice (Hebrew)', native: 'עברית', flag: '🇮🇱', popular: false },
  { code: 'id', name: 'Endonezce (Indonesian)', native: 'Bahasa Indonesia', flag: '🇮🇩', popular: false },
  { code: 'th', name: 'Tayca (Thai)', native: 'ไทย', flag: '🇹🇭', popular: false },
  { code: 'vi', name: 'Vietnamca (Vietnamese)', native: 'Tiếng Việt', flag: '🇻🇳', popular: false },
  { code: 'bg', name: 'Bulgarca (Bulgarian)', native: 'Български', flag: '🇧🇬', popular: false },
  { code: 'hr', name: 'Hırvatça (Croatian)', native: 'Hrvatski', flag: '🇭🇷', popular: false },
  { code: 'sr', name: 'Sırpça (Serbian)', native: 'Српски', flag: '🇷🇸', popular: false },
  { code: 'sk', name: 'Slovakça (Slovak)', native: 'Slovenčina', flag: '🇸🇰', popular: false },
  { code: 'da', name: 'Danca (Danish)', native: 'Dansk', flag: '🇩🇰', popular: false },
  { code: 'fi', name: 'Fince (Finnish)', native: 'Suomi', flag: '🇫🇮', popular: false },
  { code: 'no', name: 'Norveççe (Norwegian)', native: 'Norsk', flag: '🇳🇴', popular: false },
  { code: 'ca', name: 'Katalanca (Catalan)', native: 'Català', flag: '🇪🇸', popular: false },
  { code: 'ur', name: 'Urduca (Urdu)', native: 'اردو', flag: '🇵🇰', popular: false },
  { code: 'ms', name: 'Malayca (Malay)', native: 'Bahasa Melayu', flag: '🇲🇾', popular: false },
  { code: 'kk', name: 'Kazakça (Kazakh)', native: 'Қазақша', flag: '🇰🇿', popular: false },
  { code: 'uz', name: 'Özbekçe (Uzbek)', native: 'Oʻzbekcha', flag: '🇺🇿', popular: false },
];

// Legacy call sites retain their signature, but measured times must NEVER be stretched.
export const fitWordsToSegmentRange = (words: TimedWord[], _start: number, _end: number, _text: string): TimedWord[] => preserveWords(words);

export const KaraokeStudioModal: React.FC<KaraokeStudioModalProps> = ({
  isOpen,
  onClose,
  instStem,
  vocalStem,
  lang,
  onNotify,
}) => {
  const t = (key: string) => getTranslation(lang, key);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [segments, setRawSegments] = useState<LyricSegment[]>([]);
  const committedSegments=useRef<LyricSegment[]>([]);
  const loadedSourceRef=useRef('');
  const rowTextBaseline=useRef<Record<string,TimedWord[]>>({});
  type Snapshot={segments:LyricSegment[];pools:Record<string,string>};
  const history=useRef(new EditHistory<Snapshot>({segments:[],pools:{}}));
  const historyKey='uvr-history:'+(vocalStem||instStem);
  const readPools=()=>{const result:Record<string,string>={};const prefixes=['uvr-passages-v2:','uvr-passages-v3:'].map(p=>p+(vocalStem||instStem)+':');for(const key of projectStorage.keys()){if(prefixes.some(p=>key.startsWith(p))&&projectStorage.getItem(key)!==null)result[key]=projectStorage.getItem(key)!;}return result;};
  const persistHistory=()=>projectStorage.setItem(historyKey,JSON.stringify(history.current.serialize()));
  const loadSegments=(rows:LyricSegment[])=>{
    const next=repairTiming(rows).map(row=>({...row,id:row.id||crypto.randomUUID()}));
    next.forEach((row,index)=>{const old=projectStorage.getItem(poolKey(vocalStem||instStem,index,row.start));const key=poolKey(vocalStem||instStem,index,row.start,row.id);if(old&&!projectStorage.getItem(key))projectStorage.setItem(key,old);});
    const snapshot={segments:next,pools:readPools()};
    history.current=new EditHistory(snapshot);
    try{const saved=JSON.parse(projectStorage.getItem(historyKey)||'null');if(saved&&segmentSignature(saved.current.segments)===segmentSignature(next))history.current.restore(saved);}catch{}
    loadedSourceRef.current=vocalStem||instStem;
    committedSegments.current=next;segmentsRef.current=next;setRawSegments(next);
  };
  const commitSegments=(next:LyricSegment[],allowLocked=false)=>{
    const previous=committedSegments.current;
    const protectedRows=allowLocked?next:protectLockedRows(previous,next);
    const repaired=repairTiming(protectedRows).map(row=>({...row,id:row.id||crypto.randomUUID()}));
    if(JSON.stringify(previous)===JSON.stringify(repaired))return;
    committedSegments.current=repaired;segmentsRef.current=repaired;
    if(allowLocked)history.current.breakGroup();
    history.current.push({segments:repaired,pools:readPools()});
    if(allowLocked)history.current.breakGroup();
    persistHistory();setRawSegments(repaired);triggerAutoSave(repaired);
  };
  const setSegments: React.Dispatch<React.SetStateAction<LyricSegment[]>> = update => {
    const previous=committedSegments.current;
    commitSegments(typeof update==='function'?update(previous):update);
  };
  const restoreEdit=(direction:'undo'|'redo')=>{
    if(isLiveSyncMode){onNotify('warning','Önce canlı senkronu bitir');return;}
    const snapshot=history.current[direction]();if(!snapshot)return;
    for(const key of Object.keys(readPools()))if(!(key in snapshot.pools))projectStorage.removeItem(key);
    for(const [key,value] of Object.entries(snapshot.pools))projectStorage.setItem(key,value);
    committedSegments.current=snapshot.segments;segmentsRef.current=snapshot.segments;setRawSegments(snapshot.segments);persistHistory();triggerAutoSave(snapshot.segments,true);
  };
  const toggleRowLock=(index:number)=>commitSegments(committedSegments.current.map((row,i)=>i===index?{...row,locked:!row.locked}:row),true);
  const [showClearLyrics, setShowClearLyrics] = useState(false);
  const [clearingLyrics, setClearingLyrics] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const studioSurface = useRef<HTMLDivElement>(null);
  useEffect(() => setMinimized(false), [isOpen, vocalStem, instStem]);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [lyricsProgress,setLyricsProgress] = useState('Vokal ve sözler kontrol ediliyor...');
  const [alignmentError,setAlignmentError] = useState('');
  const [lyricsProgressPercent,setLyricsProgressPercent] = useState(0);
  const [lyricsQueue,setLyricsQueue] = useState({position:1,total:1,ahead:0,remaining:0});
  const [liveLyricsSegments,setLiveLyricsSegments] = useState<LyricSegment[]>([]);
  const [backgroundLyricsTasks,setBackgroundLyricsTasks] = useState<Array<{task_id:string;message:string;progress:number;queue_position:number;queue_total:number;queue_ahead:number;queue_remaining:number}>>([]);
  const [cancellingAllTasks,setCancellingAllTasks] = useState(false);
  const [aiTranscriptDraft,setAITranscriptDraft]=useState<string|null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderStatusMsg, setRenderStatusMsg] = useState('GPU · 1080p60 video işleniyor…');
  const [videoRenderError,setVideoRenderError]=useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoPlaybackFailed,setVideoPlaybackFailed]=useState(false);
  const [videoFilename, setVideoFilename] = useState('karaoke_video_1080p.mp4');
  const [renderHeading,setRenderHeading]=useState({artist:'',song:''});

  // SQLite Persistence State
  const [isSavingDb, setIsSavingDb] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const activeSavesRef = useRef(0);
  const lyricRevisionsRef = useRef<Record<string,string>>({});
  const [saveConflict,setSaveConflict] = useState(false);
  const [hasProtectedDraft,setHasProtectedDraft] = useState(false);
  const activeSourceRef = useRef(vocalStem || instStem);
  activeSourceRef.current = vocalStem || instStem;
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Import / Export & Whisper Model State
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);

  const [whisperModel, setWhisperModel] = useState<'large-v3' | 'large-v3-turbo'>('large-v3');
  const [showWhisperMenu, setShowWhisperMenu] = useState(false);
  const whisperMenuRef = useRef<HTMLDivElement>(null);

  // Whisper Language Selector State (Supports 99+ Languages & Auto Detect)
  const [selectedLyricsLang, setSelectedLyricsLang] = useState<string>('auto');
  const [alignmentLanguage, setAlignmentLanguage] = useState('auto');
  const [smartQuery,setSmartQuery]=useState<{artist:string;title:string}|null>(null);
  const [smartReport,setSmartReport]=useState<SmartReport|null>(null);
  useEffect(() => {
    if (!isOpen) return;
    const saved = projectStorage.getItem('uvr-alignment-language:' + (vocalStem || instStem));
    setAlignmentLanguage(saved && ['auto','tr','kmr','az','en','ru'].includes(saved) ? saved : 'auto');
  }, [isOpen, vocalStem, instStem]);
  const selectAlignmentLanguage = (language: string) => {
    setAlignmentLanguage(language);
    projectStorage.setItem('uvr-alignment-language:' + (vocalStem || instStem), language);
  };

  const [showLangMenu, setShowLangMenu] = useState(false);
  const [langSearchQuery, setLangSearchQuery] = useState('');
  const langMenuRef = useRef<HTMLDivElement>(null);

  // Paste & Auto-Align Lyrics Modal State
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pastedLyricsText, setPastedLyricsText] = useState('');
  const [showReferenceModal, setShowReferenceModal] = useState(false);
  const [isAligningPasted, setIsAligningPasted] = useState(false);
  const [catalogBusy, setCatalogBusy] = useState(false);

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if ((event.target as Element)?.closest?.('[data-karaoke-tool-popover]')) return;
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
      if (whisperMenuRef.current && !whisperMenuRef.current.contains(event.target as Node)) {
        setShowWhisperMenu(false);
      }
      if (langMenuRef.current && !langMenuRef.current.contains(event.target as Node)) {
        setShowLangMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Video Customization & Header Banner
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [videoQuality, setVideoQuality] = useState<'compact' | 'high' | 'maximum'>('high');
  const [editingDesign,setEditingDesign]=useState(false);
  const [selectedLayer,setSelectedLayer]=useState<LayerId>('title');
  const [motionPreview,setMotionPreview]=useState<{id:LayerId;started:number}|null>(null);
  const [design,setDesign]=useState<KaraokeDesign>({});
  const designFile=vocalStem||instStem;
  const landscapeKey=`uvr-video-design:landscape:${designFile}`;
  const portraitKey=`uvr-video-design:portrait:${designFile}`;
  const designKey=aspectRatio==='9:16'?portraitKey:landscapeKey;
  const designRef=useRef<KaraokeDesign>({});
  const designUndo=useRef<KaraokeDesign[]>([]);
  const [designUndoCount,setDesignUndoCount]=useState(0);
  const dragOrigin=useRef<KaraokeDesign|null>(null);
  useEffect(()=>{
    let stored:KaraokeDesign={};
    try{stored=JSON.parse(projectStorage.getItem(designKey)||'{}')||{};}catch{}
    designRef.current=stored;setDesign(stored);
    designUndo.current=[];setDesignUndoCount(0);dragOrigin.current=null;
  },[designKey]);
  const applyDesign=(next:KaraokeDesign)=>{
    designRef.current=next;setDesign(next);
  };
  const persistDesign=()=>projectStorage.setItem(designKey,JSON.stringify(designRef.current));
  const rememberDesign=(previous:KaraokeDesign)=>{
    designUndo.current=[...designUndo.current.slice(-39),previous];
    setDesignUndoCount(designUndo.current.length);
  };
  const changeDesign=(next:KaraokeDesign)=>{
    rememberDesign(designRef.current);applyDesign(next);persistDesign();
  };
  const finishDesignDrag=()=>{
    if(dragOrigin.current){rememberDesign(dragOrigin.current);dragOrigin.current=null;}
    persistDesign();
  };
  const transformDesign=(patch:Partial<LayerStyle>,commit=false)=>{
    if(!dragOrigin.current)dragOrigin.current=designRef.current;
    applyDesign({...designRef.current,[selectedLayer]:{...(designRef.current[selectedLayer]??layerDefaults(selectedLayer)),...patch}});
    if(commit)finishDesignDrag();
  };
  const undoDesign=()=>{
    const previous=designUndo.current.pop();if(!previous)return;
    setDesignUndoCount(designUndo.current.length);applyDesign(previous);persistDesign();
  };
  const [theme, setTheme] = useState<'gold' | 'neon' | 'cyberpunk' | 'emerald'>('gold');
  const [headerPrefix, setHeaderPrefix] = useState('orjinal karaoke');
  const [showHeader, setShowHeader] = useState(true);
  const defaultVideoTitle=()=>instStem
      .replace(/\.[^/.]+$/, '')
      .replace(/^(Ensemble|BS-Roformer|MDX|Demucs|VR|UVR)_/i, '')
      .replace(/_(Instrumental|Vocals|other|vocals|inst|drums|bass)/gi, '')
      .replace(/_\d{6,}/g, '')
      .replace(/_/g, ' ')
      .trim() || 'Karaoke Track';
  const [title, setTitle] = useState(defaultVideoTitle);
  const [artist, setArtist] = useState('UVR5 AI Studio');
  const [coverImage,setCoverImage]=useState('');
  const [coverLoading,setCoverLoading]=useState(false);
  const headingKey='uvr-video-heading:'+designFile;
  const coverKey='uvr-video-cover:'+designFile;
  const [resetBackup,setResetBackup]=useState<{
    file:string;values:Record<string,string|null>;aspect:typeof aspectRatio;theme:typeof theme;
    title:string;artist:string;tag:string;showHeader:boolean;cover:string;design:KaraokeDesign;
  }|null>(null);
  const defaultMetadata=()=>{
    let entries:Array<{filename:string;stems:string[]}>=[];
    try{entries=JSON.parse(projectStorage.getItem('uvr_library')||'[]');}catch{}
    const source=entries.find(item=>item.stems?.includes(designFile))?.filename;
    return source?parseSongMetadata(source):{artist:'UVR5 AI Studio',title:defaultVideoTitle()};
  };
  useEffect(()=>{
    if(!isOpen)return;
    let saved:{artist:string;title:string;tag?:string}|null=null;
    try{saved=JSON.parse(projectStorage.getItem(headingKey)||'null');}catch{}
    const metadata=saved??defaultMetadata();
    setArtist(metadata.artist);setTitle(metadata.title);
    setHeaderPrefix(saved?.tag??'orjinal karaoke');
    setCoverImage(projectStorage.getItem(coverKey)||'');
  },[isOpen,instStem,vocalStem]);
  const saveHeading=(nextArtist:string,nextTitle:string,tag=headerPrefix)=>projectStorage.setItem('uvr-video-heading:'+(vocalStem||instStem),JSON.stringify({artist:nextArtist,title:nextTitle,tag}));
  const resetVideoDesign=()=>{
    const keys=[landscapeKey,portraitKey,headingKey,coverKey];
    const values=Object.fromEntries(keys.map(key=>[key,projectStorage.getItem(key)]));
    const defaults=defaultMetadata();
    if(Object.values(values).every(value=>value===null)&&aspectRatio==='16:9'&&theme==='gold'&&
       showHeader&&title===defaults.title&&artist===defaults.artist&&headerPrefix==='orjinal karaoke'&&
       !coverImage&&!Object.keys(designRef.current).length)return;
    setResetBackup({
      file:designFile,values,
      aspect:aspectRatio,theme,title,artist,tag:headerPrefix,showHeader,cover:coverImage,design:designRef.current,
    });
    keys.forEach(key=>projectStorage.removeItem(key));
    applyDesign({});setAspectRatio('16:9');setTheme('gold');setShowHeader(true);
    setTitle(defaults.title);setArtist(defaults.artist);setHeaderPrefix('orjinal karaoke');setCoverImage('');
    setSelectedLayer('title');setMotionPreview(null);dragOrigin.current=null;
    designUndo.current=[];setDesignUndoCount(0);
  };
  const undoVideoDesignReset=()=>{
    if(!resetBackup||resetBackup.file!==designFile)return;
    for(const [key,value] of Object.entries(resetBackup.values)){
      if(value===null)projectStorage.removeItem(key);
      else projectStorage.setItem(key,value);
    }
    applyDesign(resetBackup.design);setAspectRatio(resetBackup.aspect);setTheme(resetBackup.theme);
    setTitle(resetBackup.title);setArtist(resetBackup.artist);setHeaderPrefix(resetBackup.tag);
    setShowHeader(resetBackup.showHeader);setCoverImage(resetBackup.cover);setResetBackup(null);
  };
  const [activeTab, setActiveTab] = useState<'verify' | 'lyrics' | 'video'>('verify');
  const [showAdvancedTools, setShowAdvancedTools] = useState(false);
  const [selectedWordIndex, setSelectedWordIndex] = useState(0);

  // Precision Audio Player State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const displayTimeRef=useRef(currentTime);displayTimeRef.current=currentTime;
  const fillNodes=useRef(new Map<HTMLElement,{word:TimedWord;previous?:TimedWord;next?:TimedWord}>());
  const [duration, setDuration] = useState(0);
  const [activeAudioSource, setActiveAudioSource] = useState<'vocal' | 'inst'>(vocalStem ? 'vocal' : 'inst');
  const restartPosition=useRef<number|null>(null);
  useEffect(()=>{
    if(!isOpen)return;
    try{
      const saved=sessionStorage.getItem('uvr-restart-karaoke:'+instStem);
      if(saved){
        const state=JSON.parse(saved);
        setActiveTab(state.tab);setShowAdvancedTools(state.tools);setActiveAudioSource(state.source);
        restartPosition.current=state.time;
        sessionStorage.removeItem('uvr-restart-karaoke:'+instStem);
      }
    }catch{}
  },[isOpen,instStem]);
  useEffect(()=>{
    if(!isOpen)return;
    const capture=()=>sessionStorage.setItem('uvr-restart-karaoke:'+instStem,JSON.stringify({tab:activeTab,tools:showAdvancedTools,source:activeAudioSource,time:audioRef.current?.currentTime??currentTime}));
    window.addEventListener('uvr-before-restart',capture);
    return()=>window.removeEventListener('uvr-before-restart',capture);
  },[isOpen,instStem,activeTab,showAdvancedTools,activeAudioSource,currentTime]);
  const [loopLineIndex, setLoopLineIndex] = useState<number | null>(null);
  const [activePlayingIndex, setActivePlayingIndex] = useState<number | null>(null);
  const [activePlayingWord, setActivePlayingWord] = useState<{ segIdx: number; wordIdx: number } | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  const wordPlayerRef = useRef<WordPlayer | null>(null);
  const wordRequestRef = useRef(0);
  const editedPlaybackStartRef = useRef<number | null>(null);
  const segmentsRef = useRef(segments);
  const loopLineRef = useRef(loopLineIndex);
  segmentsRef.current = segments;
  loopLineRef.current = loopLineIndex;
  const stopWordPreview = () => {
    wordRequestRef.current++;
    const wasPlaying = wordPlayerRef.current?.playing;
    const position = wordPlayerRef.current?.currentTime;
    wordPlayerRef.current?.stop();
    if (wasPlaying) {
      if (audioRef.current && position !== undefined) audioRef.current.currentTime = position;
      setIsPlaying(false);
    }
    setActivePlayingWord(null);
  };

  // Auto-stop audio refs for precision word/line previews
  const wordPreviewEndRef = useRef<number | null>(null);
  const linePreviewEndRef = useRef<number | null>(null);

  // Smule Spacebar Live Synchronization State
  const [isLiveSyncMode, setIsLiveSyncMode] = useState(false);
  const [liveGesture,setLiveGesture]=useState<'tap'|'hold'>('tap');
  const liveCaptureRef=useRef<{index:number;start:number}|null>(null);
  const [bulkBindingStatus,setBulkBindingStatus]=useState('');
  const bulkBindingAbort=useRef<AbortController|null>(null);
  useEffect(()=>()=>{
    const active=bulkBindingAbort.current;
    active?.abort();
    if(bulkBindingAbort.current===active)bulkBindingAbort.current=null;
  },[isOpen,vocalStem,instStem]);
  const [bulkBindingProblems,setBulkBindingProblems]=useState<string[]>([]);
  const liveSpaceHandledRef = useRef(false);
  const liveSyncFinishedRef = useRef(false);
  const [liveSyncIndex, setLiveSyncIndex] = useState<number>(0);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [spacePressStartTime, setSpacePressStartTime] = useState<number | null>(null);
  const [passageRow, setPassageRow] = useState<{index:number; original:LyricSegment} | null>(null);
  const [expandedWordRow, setExpandedWordRow] = useState<number | null>(null);
  const rowRefs = useRef<{ [key: number]: HTMLDivElement | null }>({});
  const clearResolvedBindingProblem = (index:number, row:LyricSegment) => {
    if (!fullyBound(row)) return;
    const rowNumber=index+1;
    setBulkBindingProblems(problems => problems.filter(problem => Number(/^Satır\s+(\d+)\s*:/i.exec(problem)?.[1]) !== rowNumber));
  };
  const pauseKaraokePlayback = () => {
    stopWordPreview();
    audioRef.current?.pause();
    wordPreviewEndRef.current = null;
    linePreviewEndRef.current = null;
    loopLineRef.current = null;
    setLoopLineIndex(null);
    setActivePlayingIndex(null);
    setIsPlaying(false);
  };
  useStudioPlaybackStop(pauseKaraokePlayback);

  const minimizeStudio = () => {
    studioSurface.current?.querySelectorAll<HTMLMediaElement>('audio, video').forEach(media => media.pause());
    pauseKaraokePlayback();
    liveCaptureRef.current = null;
    setIsSpacePressed(false);
    setIsLiveSyncMode(false);
    setMinimized(true);
  };

  const [showListeningReview,setShowListeningReview]=useState(false);
  useEffect(()=>setShowListeningReview(false),[isOpen,vocalStem,instStem]);
  const openListeningReview=()=>{
    stopWordPreview();audioRef.current?.pause();setIsPlaying(false);setShowListeningReview(true);
  };

  // Stop audio on close
  useEffect(() => {
    if (!isOpen && audioRef.current) {
      liveSyncFinishedRef.current=false;
      editedPlaybackStartRef.current = null;
      stopWordPreview();
      audioRef.current.pause();
      setIsPlaying(false);
      setActivePlayingIndex(null);
      setActivePlayingWord(null);
      wordPreviewEndRef.current = null;
      linePreviewEndRef.current = null;
      setIsLiveSyncMode(false);
    }
  }, [isOpen]);

  // Audio Engine Lifecycle
  useEffect(() => {
    if (!isOpen) return;
    const audioFile = activeAudioSource === 'vocal' && vocalStem ? vocalStem : instStem;
    if (!audioFile) return;

    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const audio = audioRef.current;
    const wasPlaying = isPlaying;
    const savedPos = audio.currentTime || 0;

    stopWordPreview();
    audio.src = `/output/${encodeURIComponent(audioFile)}`;
    audio.load();

    const handleLoadedMetadata = () => {
      setDuration(audio.duration || 0);
      const restorePosition = restartPosition.current ?? editedPlaybackStartRef.current ?? savedPos;
      restartPosition.current=null;
      if (restorePosition >= 0 && restorePosition < audio.duration) {
        audio.currentTime = restorePosition;
        setCurrentTime(restorePosition);
      }
      if (wasPlaying) {
        audio.play().catch(() => {});
      }
    };

    const handleTimeUpdate = () => {
      if (!wordPlayerRef.current?.playing) setCurrentTime(audio.currentTime);

      // Handle Word Preview Auto-Stop
      if (wordPreviewEndRef.current !== null && audio.currentTime >= wordPreviewEndRef.current) {
        audio.pause();
        wordPreviewEndRef.current = null;
        setActivePlayingWord(null);
      }

      // Handle Line Preview Auto-Stop (when not looping)
      if (linePreviewEndRef.current !== null && loopLineRef.current === null && audio.currentTime >= linePreviewEndRef.current) {
        audio.pause();
        linePreviewEndRef.current = null;
        setActivePlayingIndex(null);
      }

      // Handle Line Loop Mode
      if (loopLineRef.current !== null && segmentsRef.current[loopLineRef.current]) {
        const targetSeg = rowPlaybackRange(segmentsRef.current[loopLineRef.current]);
        if (audio.currentTime >= targetSeg.end) {
          audio.currentTime = targetSeg.start;
        }
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setActivePlayingIndex(null);
      setActivePlayingWord(null);
      wordPreviewEndRef.current = null;
      linePreviewEndRef.current = null;
      setIsSpacePressed(false);
    };

    const handlePlayEvent = () => setIsPlaying(true);
    const handlePauseEvent = () => {
      if (wordPlayerRef.current?.playing) return;
      setIsPlaying(false);
      setIsSpacePressed(false);
      setActivePlayingWord(null);
      wordPreviewEndRef.current = null;
      linePreviewEndRef.current = null;
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handlePlayEvent);
    audio.addEventListener('pause', handlePauseEvent);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handlePlayEvent);
      audio.removeEventListener('pause', handlePauseEvent);
    };
  }, [isOpen, activeAudioSource, vocalStem, instStem]);

  useEffect(() => {
    if (!isOpen) return;
    let frame = 0;
    let lastUi=0;
    const tick = () => {
      const precise = wordPlayerRef.current;
      const time=precise?.playing?precise.currentTime:audioRef.current&&!audioRef.current.paused?audioRef.current.currentTime:displayTimeRef.current;
      for(const [node,item] of fillNodes.current){
        if(!node.isConnected){fillNodes.current.delete(node);continue;}
        const progress=wordFillWithNeighbors(item.word,time,item.previous,item.next)*100;
        node.style.maskImage=progress<=0?'linear-gradient(transparent,transparent)':progress>=100?'none':`linear-gradient(to right,#000 ${Math.max(0,progress-4)}%,transparent ${Math.min(100,progress+4)}%)`;
      }
      // Paint the word sweep every frame without re-rendering the entire editor.
      if(performance.now()-lastUi>=100){setCurrentTime(time);lastUi=performance.now();}
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  useEffect(() => () => {
    audioRef.current?.pause();
    wordPlayerRef.current?.dispose();
  }, []);

  useEffect(() => {
    if (!isOpen || !(vocalStem || instStem)) return;
    wordPlayerRef.current ??= new WordPlayer();
    void wordPlayerRef.current.prepare(`/output/${encodeURIComponent(vocalStem || instStem)}`).catch(() => {});
  }, [isOpen, vocalStem, instStem]);

  const lyricsRequestRef = useRef(0);
  const videoRequestRef = useRef(0);
  useEffect(()=>{
    const cancelled=()=>{
      lyricsRequestRef.current++;videoRequestRef.current++;
      setLoadingLyrics(false);setBackgroundLyricsTasks([]);setLiveLyricsSegments([]);
      bulkBindingAbort.current?.abort();setBulkBindingStatus(null);
      setIsAligningPasted(false);setRendering(false);
    };
    window.addEventListener('uvr-tasks-cancelled',cancelled);
    return()=>window.removeEventListener('uvr-tasks-cancelled',cancelled);
  },[]);

  // Opening the studio must never start an AI/GPU transcription by itself.
  // Restore only an existing draft or saved database record.
  useEffect(() => {
    if(!isOpen)return;
    setVideoUrl(null);
    setSmartQuery(null);setSmartReport(null);
    const sourceFile=vocalStem||instStem;
    if(!sourceFile)return;
    loadedSourceRef.current='';setLastSavedTime(null);setSaveError('');
    const requestId=++lyricsRequestRef.current;
    setLoadingLyrics(true);
    setLyricsProgress('Kayıtlı sözler kontrol ediliyor...');
    void (async()=>{
      try{
        let draft:{segments:LyricSegment[];modifiedAt?:number;baseRevision?:string}|null=null;
        try{draft=JSON.parse(projectStorage.getItem('uvr-lyrics-draft:'+sourceFile)||'null');}catch{}
        await enqueueLyricsSave(()=>Promise.resolve());
        const saved=await api.getSavedLyrics(sourceFile).catch(error=>{if(error.status===404)return null;throw error;});
        const useDraft=preferLyricDraft(draft,saved);
        const res=useDraft&&draft
          ? {status:'success',cached:true,segments:draft.segments} as Awaited<ReturnType<typeof api.getSavedLyrics>>
          : saved??{status:'success',segments:[],updated_at:undefined};
        if(requestId!==lyricsRequestRef.current)return;
        lyricRevisionsRef.current[sourceFile]=saved?.revision||'0';
        setSaveConflict(false);
        if(draft&&!useDraft){
          projectStorage.setItem('uvr-lyrics-conflict:'+sourceFile+':'+Date.now(),JSON.stringify(draft));
          projectStorage.removeItem('uvr-lyrics-draft:'+sourceFile);
          onNotify('warning','Eski taslak ayrı korundu','Güncel kayıt yüklendi. Farklı sürüme ait taslak kaydın üzerine uygulanmadı.');
        }
        setHasProtectedDraft(projectStorage.keys().some(key=>key.startsWith('uvr-lyrics-conflict:'+sourceFile+':')&&projectStorage.getItem(key)!==null));
        const syncedSegments=uppercaseLyrics(res.segments||[]).map(seg=>({...seg,words:reconcileWords(seg.words||[],seg.text,seg.start)}));
        loadSegments(syncedSegments);
        if(useDraft)onNotify('info','Bekleyen düzenlemeler geri yüklendi');
        if(useDraft)triggerAutoSave(syncedSegments,true);
        else if(res.updated_at)setLastSavedTime(new Date(res.updated_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));
      }catch{
        if(requestId===lyricsRequestRef.current){loadSegments([]);loadedSourceRef.current='';setLastSavedTime(null);setSaveError('Kayıtlı proje yüklenemedi');}
      }finally{
        if(requestId===lyricsRequestRef.current)setLoadingLyrics(false);
      }
    })();
  }, [isOpen, instStem, vocalStem]);

  // A reopened studio did not know task ids created during an earlier visit.
  // Re-discover all active lyric jobs by song, so progress never becomes invisible.
  useEffect(()=>{
    if(!isOpen)return;
    const sourceFile=vocalStem||instStem;
    if(!sourceFile)return;
    let stopped=false;
    const refresh=async()=>{
      try{
        const data=await api.getActiveLyricsTasks(sourceFile);
        if(stopped)return;
        setBackgroundLyricsTasks(data.tasks.map(task=>({
          ...task,
          progress:Math.max(0,Math.min(100,(Number(task.progress)||0)<=1?(Number(task.progress)||0)*100:Number(task.progress)||0)),
        })));
      }catch{if(!stopped)setBackgroundLyricsTasks([]);}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),1000);
    return()=>{stopped=true;window.clearInterval(timer);setBackgroundLyricsTasks([]);};
  },[isOpen,vocalStem,instStem]);

  // Use a ref for the gesture: React rerenders must not change its start/index.
  const finishLiveRow=(end:number)=>{
    const capture=liveCaptureRef.current;
    if(!capture||!segmentsRef.current[capture.index])return;
    if(end-capture.start<0.08){
      liveCaptureRef.current=null;setIsSpacePressed(false);
      onNotify('warning','Satır kaydedilmedi','Çok kısa basış algılandı. Basılı tut modunda söz boyunca tuşu tutun.');return;
    }
    const original=segmentsRef.current[capture.index];
    const updated=recordLiveRow(original,capture.start,end);
    const next=segmentsRef.current.map((s,i)=>i===capture.index?updated:s);
    if(updated!==original){
      preservePassages(vocalStem||instStem,capture.index,original);
      segmentsRef.current=next;setSegments(next);triggerAutoSave(next);
    }else{
      onNotify('info','Bağlı satır korundu','Bu satırın ses bağlantıları ve süreleri değiştirilmeden sonraki satıra geçildi.');
    }
    const index=capture.index+1;
    setIsSpacePressed(false);setSpacePressStartTime(null);
    if(index<next.length){
      setLiveSyncIndex(index);
      liveCaptureRef.current=liveGesture==='tap'?{index,start:end}:null;
      rowRefs.current[index]?.scrollIntoView({behavior:'smooth',block:'center'});
    }else{
      liveSyncFinishedRef.current=true;
      setLiveSyncIndex(capture.index);
      liveCaptureRef.current=null;setIsLiveSyncMode(false);audioRef.current?.pause();
      stopWordPreview();wordPreviewEndRef.current=null;linePreviewEndRef.current=null;
      loopLineRef.current=null;setLoopLineIndex(null);editedPlaybackStartRef.current=null;
      onNotify('success','Canlı senkron tamamlandı','Son satırda kalındı. Bağlı kelimeler korundu; yeniden başlatmak için canlı senkron düğmesini kullan.');
    }
  };
  useEffect(()=>{
    if(!isOpen||minimized||loadingLyrics||(!isLiveSyncMode&&!liveSyncFinishedRef.current&&(activeTab!=='lyrics'||passageRow||showReferenceModal||showPasteModal)))return;
    const typing=()=>{const el=document.activeElement as HTMLElement|null;return !!el&&(el.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(el.tagName));};
    const down=(e:KeyboardEvent)=>{
      if((e.target as Element|null)?.closest?.('[data-studio-select]'))return;
      if(isLiveSyncMode&&(e.code==='Enter'||e.code==='NumpadEnter')){
        e.preventDefault();e.stopImmediatePropagation();
        liveCaptureRef.current=null;
        setIsSpacePressed(false);setSpacePressStartTime(null);
        setIsLiveSyncMode(false);
        audioRef.current?.pause();stopWordPreview();
        wordPreviewEndRef.current=null;linePreviewEndRef.current=null;
        loopLineRef.current=null;setLoopLineIndex(null);editedPlaybackStartRef.current=null;
        return;
      }
      if(e.code==='Space'){
        if(liveSyncFinishedRef.current&&!isLiveSyncMode&&!typing()){
          e.preventDefault();e.stopImmediatePropagation();liveSpaceHandledRef.current=true;return;
        }
        if(!isLiveSyncMode&&typing())return;
        if(isLiveSyncMode){liveSpaceHandledRef.current=true;e.stopImmediatePropagation();}
        e.preventDefault();if(e.repeat)return;
        if(!isLiveSyncMode){toggleMasterPlay();return;}
        const audio=audioRef.current;if(!audio)return;
        const now=audio.currentTime;
        const wasPaused=audio.paused;
        if(liveGesture==='tap'){
          if(!liveCaptureRef.current)liveCaptureRef.current={index:liveSyncIndex,start:now};
          else if(now-liveCaptureRef.current.start>=0.08)finishLiveRow(now);
        }else if(!liveCaptureRef.current){
          liveCaptureRef.current={index:liveSyncIndex,start:now};setIsSpacePressed(true);setSpacePressStartTime(now);
        }
        // Resume after processing this press; do not swallow the first boundary.
        // A completed final row clears the capture and must remain paused.
        if(wasPaused&&liveCaptureRef.current)audio.play().catch(()=>{});
      }else if(isLiveSyncMode&&!typing()){
        if(e.code==='Escape'){liveCaptureRef.current=null;setIsSpacePressed(false);setIsLiveSyncMode(false);}
        if(e.code==='Backspace'){e.preventDefault();handleLiveSyncPrev();}
        if(e.code==='ArrowRight'||e.code==='Tab'){e.preventDefault();handleLiveSyncNext();}
      }
    };
    const up=(e:KeyboardEvent)=>{
      if(e.code!=='Space'||(!isLiveSyncMode&&!liveSpaceHandledRef.current))return;
      e.preventDefault();
      e.stopImmediatePropagation();liveSpaceHandledRef.current=false;
      if(isLiveSyncMode&&liveGesture==='hold'&&liveCaptureRef.current&&audioRef.current&&!audioRef.current.paused)finishLiveRow(audioRef.current.currentTime);
    };
    const blur=()=>{if(liveGesture==='hold')liveCaptureRef.current=null;liveSpaceHandledRef.current=false;setIsSpacePressed(false);};
    window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',blur);
    return ()=>{window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',blur);};
  },[isOpen,minimized,activeTab,isLiveSyncMode,liveSyncIndex,liveGesture,loadingLyrics,isPlaying,passageRow,showReferenceModal,showPasteModal]);

  const handleLiveSyncPrev = () => {
    liveCaptureRef.current=null;setIsSpacePressed(false);
    if (liveSyncIndex > 0) {
      const prevIdx = liveSyncIndex - 1;
      setLiveSyncIndex(prevIdx);
      if (segments[prevIdx] && audioRef.current) {
        // Rewind slightly before the previous line
        const jumpTime = Math.max(0, segments[prevIdx].start - 1.0);
        seekTo(jumpTime);
        liveCaptureRef.current=liveGesture==='tap'?{index:prevIdx,start:jumpTime}:null;
      }
      rowRefs.current[prevIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleLiveSyncNext = () => {
    liveCaptureRef.current=null;setIsSpacePressed(false);
    if (liveSyncIndex < segments.length - 1) {
      const nextIdx = liveSyncIndex + 1;
      setLiveSyncIndex(nextIdx);
      liveCaptureRef.current=liveGesture==='tap'&&audioRef.current?{index:nextIdx,start:audioRef.current.currentTime}:null;
      rowRefs.current[nextIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const startLiveSyncMode = (targetIndex = 0) => {
    liveSyncFinishedRef.current=false;
    setIsLiveSyncMode(true);
    setLiveSyncIndex(targetIndex);
    setIsSpacePressed(false);

    stopWordPreview();wordPreviewEndRef.current=null;linePreviewEndRef.current=null;
    loopLineRef.current=null;setLoopLineIndex(null);editedPlaybackStartRef.current=null;
    const audio=audioRef.current;
    liveCaptureRef.current=liveGesture==='tap'&&audio?{index:targetIndex,start:audio.currentTime}:null;
    if(audio?.paused)audio.play().catch(()=>{});

    rowRefs.current[targetIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    onNotify('info', 'Smule Canlı Senkron Modu Aktif 🎙️', liveGesture==='tap'?'Mevcut konum başlangıç alındı. Satır bitince Space’e bir kez basın.':'Söz başlayınca Space’i basılı tutun, bitince bırakın.');
  };

  const pendingSaveRef = useRef<{ file: string; segments: LyricSegment[]; language: string } | null>(null);
  const bindEveryRow = async () => {
    const active=bulkBindingAbort.current;
    if(active&&!active.signal.aborted)return;
    if(active?.signal.aborted)bulkBindingAbort.current=null;
    const controller=new AbortController();bulkBindingAbort.current=controller;
    stopStudioPlayback();
    setBulkBindingStatus('Hazırlanıyor…');setBulkBindingProblems([]);
    audioRef.current?.pause();stopWordPreview();liveCaptureRef.current=null;setIsLiveSyncMode(false);
    let completed=0,skipped=0,partial=0;
    const issues:string[]=[];
    try {
      let expected=segmentsRef.current;
      const result=prepareBindingRows(expected,duration);
      const unchanged=()=>{
        if(JSON.stringify(segmentsRef.current)!==JSON.stringify(expected))throw Error('DÜZENLEME: Sözler bu sırada değişti. Yeni düzenlemeler ve tamamlanan bağlantılar korundu.');
      };
      if(result.some((row,index)=>row!==expected[index])){
        unchanged();controller.signal.throwIfAborted();
        expected=[...result];segmentsRef.current=expected;setSegments(expected);triggerAutoSave(expected);
      }
      for(let index=0;index<result.length;index++){
        controller.signal.throwIfAborted();unchanged();
        const row=result[index];
        if(row.locked||fullyBound(row)||isInstrumentalRow(row)){skipped++;continue;}
        try {
          const outcome=await smartBindRow(result,index,duration,async (target,attempt)=>{
            unchanged();
            const response=await fetch('/api/lyrics/syllables',{method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({file_name:vocalStem||instStem,segment:target,channel:attempt===2?'left':attempt===3?'right':'mix'}),
              signal:AbortSignal.any([controller.signal,AbortSignal.timeout(90000)])});
            const data=await response.json();
            if(response.status===409)throw Error('SUNUCU_MEŞGUL: Başka bir ses analizi çalışıyor. Tamamlanan bağlantılar korundu.');
            if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Ses analizi tamamlanamadı.');
            return data;
          },controller.signal,(attempt,range)=>setBulkBindingStatus(
            `Satır ${index+1}/${result.length} · Deneme ${attempt}/4 · ${range.start.toFixed(3)}–${range.end.toFixed(3)} sn`));
          unchanged();controller.signal.throwIfAborted();
          if(outcome.segment!==row){
            result[index]=outcome.segment;const next=[...result];expected=next;
            segmentsRef.current=next;setSegments(next);triggerAutoSave(next);
          }
          if(outcome.complete)completed++;
          else {
            partial++;
            const missing=outcome.segment.text.trim().split(/\s+/).filter((word,i)=>{
              if(!isSpokenToken(word))return false;
              const w=outcome.segment.words?.[i];return !w||!validRange(w.start,w.end)||w.word.toLocaleUpperCase('tr-TR')!==word.toLocaleUpperCase('tr-TR');
            });
            issues.push(`Satır ${index+1}: ${outcome.attempts} denemede tamamlanamadı. Eski ses aralığı korundu. Kontrol: ${missing.join(', ')||'kelime sırası'}.`);
            setBulkBindingProblems([...issues]);
          }
        }catch(error){
          const message=(error as Error).message;
          if(controller.signal.aborted||message.startsWith('SUNUCU_MEŞGUL')||message.startsWith('DÜZENLEME'))throw error;
          if((error as Error).name==='TimeoutError')throw Error('Bu satırın analizi uzun sürdü. Tamamlanan bağlantılar korundu; sunucudaki analiz bitince tekrar deneyin.');
          partial++;issues.push(`Satır ${index+1}: ${message}`);setBulkBindingProblems([...issues]);
        }
      }
      onNotify(issues.length?'warning':'success','Toplu ses bağlama',`${completed} satır tamamlandı, ${skipped} hazır/kilitli satır atlandı. ${partial} satır kontrol bekliyor.`);
    }catch(error){
      if(!controller.signal.aborted)onNotify('warning','Toplu bağlama',(error as Error).message);
    }finally{
      if(bulkBindingAbort.current===controller)bulkBindingAbort.current=null;
      setBulkBindingStatus('');
    }
  };
  const resumeLiveSyncFromRow = (index: number) => {
    const row = segmentsRef.current[index];
    if (!row || !audioRef.current) return;
    const range = rowPlaybackRange(row);
    const start = Number.isFinite(range.start) && range.start >= 0 && range.end > range.start
      ? range.start : audioRef.current.currentTime;
    setActiveTab('lyrics'); setShowAdvancedTools(false);
    seekTo(start);
    startLiveSyncMode(index);
  };
  const undoAllLiveSync = () => {
    liveSyncFinishedRef.current=false;
    liveCaptureRef.current = null;
    setIsLiveSyncMode(false); setIsSpacePressed(false); setSpacePressStartTime(null);
    audioRef.current?.pause(); stopWordPreview();
    wordPreviewEndRef.current = null; linePreviewEndRef.current = null;
    loopLineRef.current = null; setLoopLineIndex(null); editedPlaybackStartRef.current = null;
    const restored = clearLiveTimings(segmentsRef.current);
    segmentsRef.current = restored; setSegments(restored); triggerAutoSave(restored);
    setLiveSyncIndex(0); seekTo(0);
    onNotify('success', 'Zamanlamalar temizlendi', 'Sözler korundu. Tüm satır ve kelimeler yeniden zamanlanmayı bekliyor.');
  };
  const clearRowTiming = (index: number) => {
    const row = segmentsRef.current[index];
    if (!row) return;
    if (row.locked) { onNotify('warning', 'Satır kilitli', 'Bu satırı temizlemek için önce kilidi açın.'); return; }
    const file = vocalStem || instStem;
    const cleared = clearRowTimings(row);
    if (file) clearRowPassages(file, index, row);
    liveCaptureRef.current = null; setIsSpacePressed(false); setSpacePressStartTime(null);
    stopWordPreview(); wordPreviewEndRef.current = null; linePreviewEndRef.current = null;
    const next = segmentsRef.current.map((s, i) => i === index ? cleared : s);
    segmentsRef.current = next; setSegments(next); triggerAutoSave(next, true);
    onNotify('success', `Satır ${index + 1} temizlendi`, 'Söz korundu; satır ve kelime süreleri ile ses parçaları silindi ve veritabanına kaydedildi.');
  };
  const clearAndResumeLiveSyncFromRow = (index: number) => {
    const row = segmentsRef.current[index];
    if (!row) return;
    if (row.locked) { onNotify('warning', 'Satır kilitli', 'Bu satırdan devam etmek için önce kilidi açın.'); return; }
    const file = vocalStem || instStem;
    const cleared = clearRowTimings(row);
    if (file) clearRowPassages(file, index, row);
    const next = segmentsRef.current.map((s, i) => i === index ? cleared : s);
    segmentsRef.current = next; setSegments(next); triggerAutoSave(next, true);
    setActiveTab('lyrics'); setShowAdvancedTools(false);
    startLiveSyncMode(index);
    onNotify('info', `Satır ${index + 1} sıfırlandı`, 'Eski süreler silindi; bu satırdan canlı senkrona yeniden başlandı.');
  };
  const saveToDatabase = async (segmentsToSave: LyricSegment[], notifyUser = false, sourceFile = vocalStem || instStem, language = selectedLyricsLang) => {
    if (!sourceFile) return;
    const snapshot = repairTiming(segmentsToSave);
    activeSavesRef.current++;
    setIsSavingDb(true);setLastSavedTime(null);setSaveError('');
    try {
      await enqueueLyricsSave(async () => {
        const receipt=await api.saveLyrics(sourceFile,snapshot,language,lyricRevisionsRef.current[sourceFile]||'0');
        lyricRevisionsRef.current[sourceFile]=receipt.revision||lyricRevisionsRef.current[sourceFile]||'0';
        const key='uvr-lyrics-draft:'+sourceFile;
        try{const draft=JSON.parse(projectStorage.getItem(key)||'null');if(draft){draft.baseRevision=lyricRevisionsRef.current[sourceFile];projectStorage.setItem(key,JSON.stringify(draft));}}catch{}
      });
      const draftKey='uvr-lyrics-draft:'+sourceFile;
      try{const draft=JSON.parse(projectStorage.getItem(draftKey)||'null');if(draft&&JSON.stringify(draft.segments)===JSON.stringify(snapshot))projectStorage.removeItem(draftKey);}catch{}
      await flushProjects();
      if (activeSourceRef.current === sourceFile && !pendingSaveRef.current && JSON.stringify(committedSegments.current) === JSON.stringify(snapshot)) {
        setLastSavedTime(new Date().toLocaleTimeString());setSaveError('');
        if (notifyUser) onNotify('success', 'Proje kaydedildi', 'Sözler, kelime zamanları ve proje ayarları diske kaydedildi.');
      }
    } catch (err) {
      const conflict=[409,428].includes((err as {status?:number}).status||0);
      if(activeSourceRef.current === sourceFile){setLastSavedTime(null);setSaveConflict(conflict);setSaveError(conflict?'Yeni kayıt korundu · Sürüm çakışması':'Kaydedilemedi · Tekrar dene');}
      onNotify('warning',conflict?'Yeni kaydın üzerine yazılmadı':'Kaydedilemedi',conflict?'Düzenlemeleriniz taslakta duruyor. Güncel kaydı yükleyebilirsiniz.':'Son düzenleme kaydedilemedi. Yeniden kaydetmeyi deneyin.');
      throw err;
    } finally { activeSavesRef.current--;setIsSavingDb(activeSavesRef.current > 0); }
  };

  const flushPendingSave = () => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = null;
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending) void saveToDatabase(pending.segments, false, pending.file, pending.language).catch(() => {});
  };

  const triggerAutoSave = (newSegments: LyricSegment[], immediate = false) => {
    newSegments=protectLockedRows(committedSegments.current,newSegments);
    setLastSavedTime(null);setSaveError('');
    projectStorage.setItem('uvr-lyrics-draft:'+(vocalStem||instStem),JSON.stringify({segments:newSegments,language:selectedLyricsLang,modifiedAt:Date.now(),baseRevision:lyricRevisionsRef.current[vocalStem||instStem]||'0'}));
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    pendingSaveRef.current = { file: vocalStem || instStem, segments: structuredClone(newSegments), language: selectedLyricsLang };
    // Keep side effects outside React's state updater; the snapshot is the NEW value.
    saveTimeoutRef.current = setTimeout(flushPendingSave, immediate ? 0 : 350);
  };

  const saveCurrentProject = async (notifyUser = false) => {
    // A restart during initial loading must not replace a saved song with [].
    if(loadedSourceRef.current !== (vocalStem || instStem))return;
    if(saveTimeoutRef.current)clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current=null;
    pendingSaveRef.current=null;
    await saveToDatabase(committedSegments.current, notifyUser);
  };

  useEffect(() => {
    return () => flushPendingSave();
  }, [isOpen, vocalStem, instStem]);

  const flushCurrentProject = async () => {
    // A clean editor can hold an older snapshot than the database. Restarting
    // must drain real edits without writing that stale snapshot over new work.
    if(pendingSaveRef.current)await saveCurrentProject();
    else await enqueueLyricsSave(()=>Promise.resolve());
    await flushProjects();
  };
  const reloadCurrentLyrics = async () => {
    const file=vocalStem||instStem;
    const requestId=++lyricsRequestRef.current;
    if(saveTimeoutRef.current)clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current=null;pendingSaveRef.current=null;
    try{
      await enqueueLyricsSave(()=>Promise.resolve());
      const latest=await api.getSavedLyrics(file);
      if(requestId!==lyricsRequestRef.current||activeSourceRef.current!==file)return;
      const key='uvr-lyrics-draft:'+file;
      const draft=projectStorage.getItem(key);
      if(draft)projectStorage.setItem('uvr-lyrics-conflict:'+file+':'+Date.now(),draft);
      if(draft)setHasProtectedDraft(true);
      projectStorage.removeItem(key);
      await flushProjects();
      if(requestId!==lyricsRequestRef.current||activeSourceRef.current!==file)return;
      lyricRevisionsRef.current[file]=latest.revision||'0';
      loadSegments(latest.segments);setSaveConflict(false);setSaveError('');setLastSavedTime('Kayıtlı');
      onNotify('success','Güncel kayıt yüklendi','Önceki düzenleme ayrı taslak olarak korundu.');
    }catch(error){onNotify('warning','Güncel kayıt yüklenemedi',(error as Error).message);}
  };
  const downloadProtectedDraft = () => {
    const file=vocalStem||instStem;
    const keys=projectStorage.keys().filter(key=>key.startsWith('uvr-lyrics-conflict:'+file+':')&&projectStorage.getItem(key)!==null).sort();
    const raw=(saveConflict?projectStorage.getItem('uvr-lyrics-draft:'+file):null)||projectStorage.getItem(keys.at(-1)||'');
    try{
      const draft=JSON.parse(raw||'null');
      if(!draft||!Array.isArray(draft.segments))throw Error('Korunan taslak bulunamadı.');
      const url=URL.createObjectURL(new Blob([serializeProject(draft.segments,{source_file:file})],{type:'application/json'}));
      const link=document.createElement('a');link.href=url;link.download=file.replace(/\.[^.]+$/,'')+'_korunan_taslak.json';
      document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    }catch(error){onNotify('warning','Taslak indirilemedi',(error as Error).message);}
  };
  useEffect(()=>{if(!isOpen)return;return registerProjectFlusher(()=>flushCurrentProject());},[vocalStem,instStem,isOpen,selectedLyricsLang]);
  useEffect(()=>{
    if(!isOpen||minimized)return;
    const handleHistoryKey=(event:KeyboardEvent)=>{
      if(!(event.ctrlKey||event.metaKey)||passageRow!==null)return;
      if((event.target as HTMLElement)?.closest?.('input,textarea,[contenteditable="true"]'))return;
      const key=event.key.toLowerCase();
      if(key==='z'||key==='y'){event.preventDefault();event.stopPropagation();restoreEdit(key==='y'||event.shiftKey?'redo':'undo');}
    };
    window.addEventListener('keydown',handleHistoryKey,true);return()=>window.removeEventListener('keydown',handleHistoryKey,true);
  },[isOpen,minimized,isLiveSyncMode,passageRow]);

  useEffect(() => () => { lyricsRequestRef.current++; }, [isOpen, vocalStem, instStem]);

  const fetchInitialLyrics = async (
    sourceFile: string,
    force = false,
    targetModel = whisperModel,
    rawLyrics?: string,
    targetLang = selectedLyricsLang
  ) => {
    const requestId = ++lyricsRequestRef.current;
    const editorSnapshot=JSON.stringify(segmentsRef.current);
    stopStudioPlayback();
    setLoadingLyrics(true);
    setLyricsProgress('Vokal ve sözler kontrol ediliyor...');
    setLyricsProgressPercent(0);
    setLiveLyricsSegments([]);
    setLyricsQueue({position:1,total:1,ahead:0,remaining:0});
    stopWordPreview();
    audioRef.current?.pause();
    flushPendingSave();
    await enqueueLyricsSave(() => Promise.resolve());
    try {
      const res = await api.transcribeLyrics(sourceFile,targetLang,force,targetModel,rawLyrics,status=>{
            setLyricsProgress(status.message);
            setLyricsProgressPercent(status.progress);
            setLyricsQueue({position:status.queuePosition,total:status.queueTotal,ahead:status.queueAhead,remaining:status.queueRemaining});
            if(status.segments?.length)setLiveLyricsSegments(uppercaseLyrics(status.segments));
          });
      if (requestId !== lyricsRequestRef.current) return;
      if(JSON.stringify(segmentsRef.current)!==editorSnapshot)throw Error('Analiz sırasında düzenlemeler değişti. Yeni düzenlemeniz korundu; sonucu uygulamak için güncel kaydı yükleyin.');
      if(res.revision!==undefined)lyricRevisionsRef.current[sourceFile]=res.revision;
      if (res.segments && res.segments.length > 0) {
        const syncedSegments = uppercaseLyrics(res.segments).map(seg => ({...seg, words:reconcileWords(seg.words || [],seg.text,seg.start)}));
        loadSegments(syncedSegments);
        if (!res.cached && !rawLyrics) setShowReferenceModal(true);
        if (JSON.stringify(committedSegments.current) !== JSON.stringify(res.segments)||projectStorage.getItem('uvr-lyrics-draft:'+sourceFile)) triggerAutoSave(committedSegments.current, false);
        if (res.cached) {
          const savedAt = res.updated_at
            ? new Date(res.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Kayıtlı';
          setLastSavedTime(savedAt);
          onNotify(
            'success',
            'Veritabanından Yüklendi',
            `${res.segments.length} satır kayıtlı şarkı sözü SQLite veritabanından anında yüklendi.`
          );
        } else {
          setLastSavedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          const modelTitle = targetModel === 'large-v3' ? 'Whisper Large-V3 (Full HQ - 32 Katman)' : 'Whisper Large-V3-Turbo (Hızlı)';
          const activeL = WHISPER_LANGUAGES.find((l) => l.code === (targetLang || 'auto')) || { name: targetLang, flag: '🌐' };
          if(!rawLyrics)onNotify(
            'success',
            'Sözler Çıkarıldı & Kaydedildi!',
            `${res.segments.length} satır şarkı sözü [${activeL.flag} ${activeL.name}] diliyle ${modelTitle} tarafından başarıyla çıkarıldı.`
          );
        }
      } else {
        loadSegments([]);
      }
      return res;
    } catch (err: any) {
      if (requestId === lyricsRequestRef.current) onNotify('warning', 'Hizalama tamamlanamadı', err.message || 'Mevcut sözler korundu.');
      throw err;
    } finally {
      if (requestId === lyricsRequestRef.current) setLoadingLyrics(false);
    }
  };

  const alignSuppliedLyrics=async(smart?:{artist:string;title:string})=>{
    if(loadingLyrics||bulkBindingStatus||(!smart&&!segmentsRef.current.some(s=>s.text.trim()&&!isInstrumentalRow(s))))return;
    if(smart){
      if(segmentsRef.current.some(row=>row.locked||row.words?.some(w=>w.timing_source==='manual'&&w.end>w.start))){
        onNotify('warning','Manuel zamanlar korundu','Kilitli veya elle bağlanmış satırlar var. Bu çalışma için Otomatik senkronla ve bağla seçeneğini kullanın.');
        return;
      }
      if(segmentsRef.current.length&&!window.confirm('Başarılı olursa mevcut sözler ve otomatik zamanlar seçilen sürümle değişecek. Geri Al ile dönebilirsiniz. Devam edilsin mi?'))return;
      setSmartQuery(null);setSmartReport(null);
    }
    const requestId=++lyricsRequestRef.current;
    const snapshot=JSON.parse(JSON.stringify(segmentsRef.current)) as LyricSegment[];
    setAlignmentError('');
    stopStudioPlayback();
    setLoadingLyrics(true);setLyricsProgress('Verdiğiniz sözler senkronlanıyor…');setLyricsProgressPercent(0);
    setLiveLyricsSegments([]);setLyricsQueue({position:1,total:1,ahead:0,remaining:0});
    audioRef.current?.pause();stopWordPreview();liveCaptureRef.current=null;setIsLiveSyncMode(false);
    try{
      flushPendingSave();await enqueueLyricsSave(()=>Promise.resolve());
      const result=await api.alignSuppliedLyrics(vocalStem||instStem,snapshot,(message,progress)=>{
        if(requestId===lyricsRequestRef.current){setLyricsProgress(message);setLyricsProgressPercent(progress);}
      },instStem,alignmentLanguage,smart);
      if(requestId!==lyricsRequestRef.current)return;
      if(JSON.stringify(segmentsRef.current)!==JSON.stringify(snapshot))throw Error('Sözler bu sırada değişti; yeni düzenlemelerin korundu.');
      const report=result.alignment_report;
      if(smart){
        if(!report.smart||!report.smart_input?.length||!report.linked_words)throw Error('Güvenilir bir bağlantı kurulamadı. Mevcut sözler korundu.');
        validateSuppliedResult(report.smart_input,result.segments);
        commitSegments(result.segments);
        setSmartReport(report.smart);
      }else{
        validateSuppliedResult(snapshot,result.segments);
        loadSegments(result.segments);triggerAutoSave(result.segments);setSmartReport(null);
      }
      setBulkBindingProblems([]);setActiveTab('lyrics');
      const coverage=report.quality?.audit_coverage;
      onNotify(coverage?.complete===false?'warning':'info','Kelime ve hece denetimi',
        `${report.phrase_audited_words||0} kelimede model uzlaşması, ${report.automatic_syllables||0} ölçülmüş hece aralığı. ${coverage?.complete===false?'Bütün kelimeler çapraz doğrulanamadı; tamamlandı bilgisi yüzde 100 doğruluk anlamına gelmez.':'Model uzlaşması insan doğrulaması değildir.'}`);
      onNotify(report.review_rows.length||report.repeat_review_candidates?.length||report.refinement_warnings?.length||report.quality?.audit_coverage?.complete===false?'warning':'success','Otomatik senkron ve bağlama',
        `${report.target_words?`${report.linked_words}/${report.target_words} kelime bağlı.`:'Mevcut doğrulanmış kelime bağlantıları korundu.'} ${report.repeated_rows_added||0} sesle doğrulanmış tekrar satırı eklendi. ${report.terminal_repeats_added?`${report.terminal_repeats_added} kesilmiş dönüşün tamamlanan ifadesi eklendi; duyulmayan devamı eklenmedi. `:''}${report.solo_count||0} müzik aralığına SOLO etiketi yerleştirildi. ${report.review_rows.length} satır dinleme kontrolü bekliyor. ${report.refinement_warnings?.length?`${report.refinement_warnings.length} ek kontrol tamamlanamadı; önceki güvenli sonuç korundu. `:''}${report.quality?.estimated_words.length?`${report.quality.estimated_words.length} kelimenin süresi tahmini. `:''}${report.repeat_review_candidates?.length?`${report.repeat_review_candidates.length} kesilmiş dönüş otomatik eklenmedi; dinleyerek kontrol edin. `:''}Tekrar taraması tüm dönüşleri bulmayı garanti etmez.`);
    }catch(error){if(requestId===lyricsRequestRef.current){setAlignmentError((error as Error).message);onNotify('warning','Senkron tamamlanamadı',(error as Error).message);}}
    finally{if(requestId===lyricsRequestRef.current)setLoadingLyrics(false);}
  };

  const clearSongLyrics=async()=>{
    if(clearingLyrics||loadingLyrics||bulkBindingStatus)return;
    const file=vocalStem||instStem;
    if(!file)return;
    const requestId=++lyricsRequestRef.current;
    setClearingLyrics(true);
    audioRef.current?.pause();stopWordPreview();liveCaptureRef.current=null;
    setIsLiveSyncMode(false);setIsSpacePressed(false);wordRequestRef.current++;
    try{
      flushPendingSave();await enqueueLyricsSave(()=>Promise.resolve());
      await enqueueLyricsSave(async()=>{
        const receipt=await api.saveLyrics(file,[],selectedLyricsLang,lyricRevisionsRef.current[file]||'0');
        lyricRevisionsRef.current[file]=receipt.revision||'0';
      });
      projectStorage.removeItem('uvr-lyrics-draft:'+file);
      projectStorage.removeItem('uvr-history:'+file);
      const prefixes=['uvr-passages-v2:','uvr-passages-v3:'].map(prefix=>prefix+file+':');
      for(const key of projectStorage.keys())if(prefixes.some(prefix=>key.startsWith(prefix)))projectStorage.removeItem(key);
      // A success message must mean both the lyric DB and draft/history outbox
      // are on disk, so an immediate reload cannot recover the old draft.
      await flushProjects();
      if(requestId!==lyricsRequestRef.current)return;
      loadSegments([]);setLiveLyricsSegments([]);setBulkBindingProblems([]);setPassageRow(null);
      setLastSavedTime(new Date().toLocaleTimeString());setShowClearLyrics(false);
      onNotify('success','Söz satırları silindi','Yalnızca bu şarkının sözleri, SOLO satırları ve kelime bağlantıları temizlendi.');
    }catch(error){onNotify('error','Sözler silinemedi',(error as Error).message);}
    finally{setClearingLyrics(false);}
  };

  const cancelAllTasks=async()=>{
    if(!window.confirm('Çalışan ve bekleyen tüm görevler sonlandırılsın mı? Kayıtlı sözler ve ses dosyaları korunur.'))return;
    setCancellingAllTasks(true);
    try{
      const result=await api.cancelAllTasks();
      lyricsRequestRef.current++;
      setLoadingLyrics(false);setBackgroundLyricsTasks([]);setLiveLyricsSegments([]);
      onNotify('warning','Görevler durduruluyor',`${result.deleted_tasks} tamamlanmamış göreve iptal sinyali gönderildi. Sunucu bağlantısı açık.`);
    }catch(error){onNotify('error','Görevler sonlandırılamadı',error instanceof Error?error.message:'Bilinmeyen hata');}
    finally{setCancellingAllTasks(false);}
  };

  const handleSegmentChange = (index: number, field: keyof LyricSegment, val: string | number) => {
    if (field === 'text') {
      preservePassages(vocalStem || instStem, index, segments[index]);
      val = uppercaseLyric(String(val));
    }
    setSegments((prev) => {
      const next = [...prev];
      let currentSeg = { ...next[index], [field]: val };
      const s = Number(currentSeg.start) || 0;
      const e = Number(currentSeg.end) || (s + 2.0);
      currentSeg.words = field === 'text' ? reconcileWords(rowTextBaseline.current[currentSeg.id||String(index)] || currentSeg.words || [], currentSeg.text || '', s) : fitWordsToSegmentRange(
        currentSeg.words || [],
        s,
        Math.max(s + 0.1, e),
        currentSeg.text || ''
      );
      next[index] = currentSeg;
      triggerAutoSave(next, false);
      return next;
    });
  };

  // Helper to ensure word-level timestamps exist for a segment
  const getSegmentWords = (seg: LyricSegment): TimedWord[] => {
    seg=instrumentalTiming(seg);
    const rawWords = (seg.text || '').trim().split(/\s+/).filter(Boolean);
    if (rawWords.length === 0) return [];
    if (seg.words && seg.words.length === rawWords.length) {
      return seg.words;
    }
    return fitWordsToSegmentRange(seg.words || [], seg.start, seg.end, seg.text);
  };

  const handleWordTimeChange = (segIdx: number, wordIdx: number, field: 'start' | 'end', val: number) => {
    const word = getSegmentWords(segments[segIdx])[wordIdx];
    if (!word || !Number.isFinite(val)) return;
    // Discard any already scheduled clip before changing its boundaries.
    stopWordPreview();
    audioRef.current?.pause();
    wordPreviewEndRef.current = null;
    linePreviewEndRef.current = null;
    setActivePlayingIndex(null);
    setIsPlaying(false);
    const start = field === 'start' ? Math.max(0, Number(val.toFixed(3)))
      : val < word.start ? Math.max(0, Number((val - 0.05).toFixed(3))) : word.start;
    editedPlaybackStartRef.current = start;
    loopLineRef.current = null;
    setLoopLineIndex(null);
    if (audioRef.current) audioRef.current.currentTime = start;
    setCurrentTime(start);
    setSegments((prev) => {
      const next = [...prev];
      const currentSeg = { ...next[segIdx] };
      const words = [...getSegmentWords(currentSeg)];
      if (!words[wordIdx]) return prev;

      const clampedVal = Math.max(0, Number(val.toFixed(3)));
      words[wordIdx] = { ...words[wordIdx], [field]: clampedVal, timing_source: "manual", needs_review: false };

      if (field === 'start' && words[wordIdx].start > words[wordIdx].end) {
        words[wordIdx].end = Number((words[wordIdx].start + 0.05).toFixed(3));
      } else if (field === 'end' && words[wordIdx].end < words[wordIdx].start) {
        words[wordIdx].start = Math.max(0, Number((words[wordIdx].end - 0.05).toFixed(3)));
      }

      next[segIdx] = applyEditedWordTimes(currentSeg, words);
      triggerAutoSave(next, false);
      return next;
    });
  };

  const handleWordTextChange = (segIdx: number, wordIdx: number, newText: string) => {
    newText = uppercaseLyric(newText);
    setSegments((prev) => {
      const next = [...prev];
      const currentSeg = { ...next[segIdx] };
      const words = [...getSegmentWords(currentSeg)];
      if (!words[wordIdx]) return prev;
      words[wordIdx] = { ...words[wordIdx], word: newText, needs_review: true };
      currentSeg.words = words;
      currentSeg.text = words.map((w) => w.word).join(' ');
      next[segIdx] = currentSeg;
      triggerAutoSave(next, false);
      return next;
    });
  };

  const stepWordTime = (segIdx: number, wordIdx: number, field: 'start' | 'end', delta: number) => {
    const seg = segments[segIdx];
    if (!seg) return;
    const words = getSegmentWords(seg);
    if (!words[wordIdx]) return;
    const curVal = Number(words[wordIdx][field]) || 0;
    handleWordTimeChange(segIdx, wordIdx, field, curVal + delta);
  };

  const setPlayheadToWord = (segIdx: number, wordIdx: number, field: 'start' | 'end') => {
    const cur = Number((wordPlayerRef.current?.playing ? wordPlayerRef.current.currentTime : (audioRef.current?.currentTime || 0)).toFixed(3));
    setSegments((prev) => {
      const next = [...prev];
      const currentSeg = { ...next[segIdx] };
      const words = [...getSegmentWords(currentSeg)];
      if (!words[wordIdx]) return prev;

      words[wordIdx] = { ...words[wordIdx], [field]: cur, timing_source: "manual", needs_review: false };

      next[segIdx] = applyEditedWordTimes(currentSeg, words);
      triggerAutoSave(next, false);
      return next;
    });
    onNotify('info', 'Kelime Zamanı Ayarlandı', `Kelime ${field === 'start' ? 'başlangıç' : 'bitiş'} zamanı ${formatPrecisionTime(cur)} yapıldı.`, 1200);
  };

  const playWord = async (segIdx: number, wordIdx: number) => {
    setShowListeningReview(false);
    editedPlaybackStartRef.current = null;
    if (loadingLyrics) return;
    const word = segments[segIdx]?.words?.[wordIdx];
    if (!word) return;
    if (activePlayingWord?.segIdx === segIdx && activePlayingWord.wordIdx === wordIdx && wordPlayerRef.current?.playing) {
      stopWordPreview(); setIsPlaying(false); return;
    }
    // A rejected word must not leave the previous word/line playing.
    stopWordPreview();
    audioRef.current?.pause();
    linePreviewEndRef.current = null;
    setActivePlayingIndex(null);
    setIsPlaying(false);
    const requestId = ++wordRequestRef.current;
    try {
      const all = segments.flatMap(seg => seg.words || []);
      const index = all.indexOf(word);
      // An overlap must remain audible while the user repairs it. It still
      // blocks synchronized fill/export through their separate validation.
      checkWordInterval(word);
      if (word.start < (all[index - 1]?.end ?? 0) - 1e-7 || word.end > (all[index + 1]?.start ?? Infinity) + 1e-7) {
        onNotify('warning', 'Kelime süreleri çakışıyor', 'Ayarladığınız aralık çalınıyor; komşu kelime de duyulabilir. Başlangıç ve bitiş sınırlarını kontrol edin.');
      }
      wordPlayerRef.current ??= new WordPlayer();
      const file = vocalStem || instStem;
      const started = await wordPlayerRef.current.play(`/output/${encodeURIComponent(file)}`, word.start, word.end, () => {
        setIsPlaying(false); setActivePlayingWord(null); setCurrentTime(word.end);
        if (audioRef.current) audioRef.current.currentTime = word.end;
      });
      if (!started || requestId !== wordRequestRef.current) return;
      setCurrentTime(word.start);
      setActivePlayingWord({ segIdx, wordIdx });
      setIsPlaying(true);
    } catch (err: any) {
      if (err.name !== 'AbortError' && requestId === wordRequestRef.current) onNotify('warning', 'Kelime dinlenemedi', err.message);
    }
  };

  const distributeWordsEvenly = (segIdx: number) => {
    setSegments((prev) => {
      const next = [...prev];
      const currentSeg = { ...next[segIdx] };
      const rawWords = (currentSeg.text || '').trim().split(/\s+/).filter(Boolean);
      if (rawWords.length === 0) return prev;
      const totalDur = Math.max(0.1, currentSeg.end - currentSeg.start);
      const perWord = totalDur / rawWords.length;
      currentSeg.words = rawWords.map((w, i) => ({
        word: w, timing_source: "estimated" as const, needs_review: true,
        start: Number((currentSeg.start + i * perWord).toFixed(3)),
        end: Number((currentSeg.start + (i + 1) * perWord).toFixed(3)),
      }));
      next[segIdx] = currentSeg;
      triggerAutoSave(next, true);
      return next;
    });
    onNotify('success', 'Eşit Dağıtıldı', 'Kelimeler satır süresi boyunca eşit aralıklarla dağıtıldı.', 1500);
  };

  const distributeWordsBySyllables = (segIdx: number) => {
    setSegments((prev) => {
      const next = [...prev];
      const currentSeg = { ...next[segIdx] };
      const rawWords = (currentSeg.text || '').trim().split(/\s+/).filter(Boolean);
      if (rawWords.length === 0) return prev;

      const vowels = new Set('aeıioöuüAEIİOÖUÜ');
      const weights = rawWords.map((w) => {
        let vCount = 0;
        for (const c of w) { if (vowels.has(c)) vCount++; }
        return Math.max(1, vCount || Math.ceil(w.length * 0.4));
      });
      const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
      const totalDur = Math.max(0.2, currentSeg.end - currentSeg.start);

      let curStart = currentSeg.start;
      currentSeg.words = rawWords.map((w, i) => {
        const wDur = (weights[i] / totalWeight) * totalDur;
        const wStart = Number(curStart.toFixed(3));
        const wEnd = Number((curStart + wDur).toFixed(3));
        curStart += wDur;
        return { word: w, start: wStart, end: wEnd, timing_source: "estimated" as const, needs_review: true };
      });
      next[segIdx] = currentSeg;
      triggerAutoSave(next, true);
      return next;
    });
    onNotify('success', 'Heceye Göre Dağıtıldı', 'Kelimeler hece uzunluklarına göre akıllıca dağıtıldı.', 1500);
  };

  const handleAddWord = (segIdx: number) => {
    setSegments((prev) => {
      const next = [...prev];
      const currentSeg = { ...next[segIdx] };
      const words = [...getSegmentWords(currentSeg)];
      const lastWord = words[words.length - 1];
      const newStart = lastWord ? lastWord.end : currentSeg.start;
      const newEnd = Number((newStart + 0.5).toFixed(3));
      words.push({ word: 'yeni', start: newStart, end: newEnd });
      currentSeg.words = words;
      currentSeg.text = words.map((w) => w.word).join(' ');
      currentSeg.end = Math.max(currentSeg.end, newEnd);
      next[segIdx] = currentSeg;
      triggerAutoSave(next, true);
      return next;
    });
  };

  const handleDeleteWord = (segIdx: number, wordIdx: number) => {
    setSegments((prev) => {
      const next = [...prev];
      const currentSeg = { ...next[segIdx] };
      const words = getSegmentWords(currentSeg).filter((_, i) => i !== wordIdx);
      currentSeg.words = words;
      currentSeg.text = words.map((w) => w.word).join(' ');
      next[segIdx] = currentSeg;
      triggerAutoSave(next, true);
      return next;
    });
  };

  const handleAddSegment = (index?: number) => {
    if (loadingLyrics) return;
    setSegments((prev) => {
      const next = [...prev];
      if (index !== undefined && next[index]) {
        // Row-level insert (insert right below current row)
        const prevEnd = Number(next[index].end) || 0;
        const nextStart = next[index + 1] ? Number(next[index + 1].start) : prevEnd + 3;
        const newSeg: LyricSegment = {
          start: Number(prevEnd.toFixed(3)),
          end: Number(Math.max(prevEnd + 0.5, nextStart).toFixed(3)),
          text: '',
        };
        next.splice(index + 1, 0, newSeg);
      } else {
        // Top Toolbar "Satır Ekle" Button: Add empty line at the very top (en üste boş satır)
        const firstStart = next.length > 0 ? Number(next[0].start) : 3.0;
        const newSeg: LyricSegment = {
          start: 0.0,
          end: Number(Math.max(0.5, firstStart).toFixed(3)),
          text: '',
        };
        next.unshift(newSeg);
      }
      triggerAutoSave(next, true);
      return next;
    });
  };

  const handleDeleteSegment = (index: number) => {
    setSegments((prev) => {
      const next = prev.filter((_, i) => i !== index);
      triggerAutoSave(next, true);
      return next;
    });
  };

  // Export Lyrics to JSON, LRC or SRT file
  const handleExport = (format: 'json' | 'lrc' | 'srt') => {
    if (segments.length === 0) {
      onNotify('warning', 'Dışa Aktarılacak Söz Yok', 'Lütfen önce en az bir satır söz ekleyin.');
      return;
    }

    const baseName = (instStem || vocalStem || 'karaoke_lyrics').replace(/\.[^/.]+$/, '').replace(/_(Instrumental|Vocals|other).*/i, '');
    let content = '';
    let mimeType = 'text/plain;charset=utf-8';
    const fileExt = format;

    if (format === 'json') {
      content = serializeProject(segments, { title, artist, duration, source_file: vocalStem || instStem });
      mimeType = 'application/json;charset=utf-8';
    } else if (format === 'lrc') {
      const lines = [
        `[ti:${title || baseName}]`,
        `[ar:${artist || 'UVR5 Studio'}]`,
        `[length:${formatPrecisionTime(duration)}]`,
      ];
      segments.forEach((s) => {
        const startSec = Number(s.start) || 0;
        const mins = Math.floor(startSec / 60);
        const secs = (startSec % 60).toFixed(3).padStart(5, '0');
        lines.push(`[${mins.toString().padStart(2, '0')}:${secs}]${s.text.trim()}`);
      });
      content = lines.join('\n');
    } else if (format === 'srt') {
      const srtBlocks = segments.map((s, idx) => {
        const stSec = Number(s.start) || 0;
        const enSec = Number(s.end) || stSec + 2.0;

        const stH = Math.floor(stSec / 3600);
        const stM = Math.floor((stSec % 3600) / 60);
        const stS = Math.floor(stSec % 60);
        const stMs = Math.floor((stSec - Math.floor(stSec)) * 1000);

        const enH = Math.floor(enSec / 3600);
        const enM = Math.floor((enSec % 3600) / 60);
        const enS = Math.floor(enSec % 60);
        const enMs = Math.floor((enSec - Math.floor(enSec)) * 1000);

        const stStr = `${stH.toString().padStart(2, '0')}:${stM.toString().padStart(2, '0')}:${stS.toString().padStart(2, '0')},${stMs.toString().padStart(3, '0')}`;
        const enStr = `${enH.toString().padStart(2, '0')}:${enM.toString().padStart(2, '0')}:${enS.toString().padStart(2, '0')},${enMs.toString().padStart(3, '0')}`;

        return `${idx + 1}\n${stStr} --> ${enStr}\n${s.text.trim()}\n`;
      });
      content = srtBlocks.join('\n');
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}_lyrics.${fileExt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Let the browser finish consuming the download before releasing its blob.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);

    onNotify('success', 'Dışa Aktarıldı (Export) 📤', `${segments.length} satır söz ve süre ${format.toUpperCase()} formatında indirildi.`);
    setShowExportMenu(false);
  };

  // Import Lyrics from JSON, LRC or SRT file
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (loadingLyrics) return;
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const fileName = file.name.toLowerCase();
      let importedSegments: LyricSegment[] = [];

      if (fileName.endsWith('.json')) {
        importedSegments = importProject(text);
      } else if (fileName.endsWith('.lrc')) {
        const lines = text.split(/\r?\n/);
        const lrcEntries: { start: number; text: string }[] = [];
        const timeRegex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g;

        lines.forEach((line) => {
          const matches = [...line.matchAll(timeRegex)];
          const cleanText = line.replace(timeRegex, '').trim();
          if (cleanText) {
            matches.forEach((m) => {
              const mins = parseInt(m[1], 10) || 0;
              const secs = parseInt(m[2], 10) || 0;
              const frac = m[3] ? parseFloat(`0.${m[3]}`) : 0;
              const totalSec = mins * 60 + secs + frac;
              lrcEntries.push({ start: Number(totalSec.toFixed(3)), text: cleanText });
            });
          }
        });

        lrcEntries.sort((a, b) => a.start - b.start);
        importedSegments = lrcEntries.map((entry, idx) => {
          const nextStart = lrcEntries[idx + 1] ? lrcEntries[idx + 1].start : entry.start + 3.0;
          return {
            start: entry.start,
            end: Number(Math.max(entry.start + 0.5, nextStart - 0.2).toFixed(3)),
            text: entry.text,
          };
        });
      } else if (fileName.endsWith('.srt')) {
        const blocks = text.split(/\r?\n\r?\n/);
        blocks.forEach((block) => {
          const lines = block.trim().split(/\r?\n/);
          if (lines.length >= 2) {
            const timeLine = lines.find((l) => l.includes('-->'));
            if (timeLine) {
              const [stStr, enStr] = timeLine.split('-->').map((s) => s.trim());
              const parseSrtTime = (tStr: string) => {
                const parts = tStr.replace(',', '.').split(':');
                if (parts.length === 3) {
                  return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseFloat(parts[2]);
                }
                return 0;
              };
              const start = Number(parseSrtTime(stStr).toFixed(3));
              const end = Number(parseSrtTime(enStr).toFixed(3));
              const textLines = lines.slice(lines.indexOf(timeLine) + 1).join(' ').trim();
              if (textLines) {
                importedSegments.push({ start, end, text: textLines });
              }
            }
          }
        });
      } else {
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
        if (lines.length > 0) {
          const totalDur = duration > 0 ? duration : lines.length * 4.0;
          const step = totalDur / lines.length;
          importedSegments = lines.map((l, idx) => ({
            start: Number((idx * step).toFixed(3)),
            end: Number(((idx + 1) * step - 0.3).toFixed(3)),
            text: l,
          }));
        }
      }

      if (importedSegments.length > 0) {
        const capitalized = uppercaseLyrics(importedSegments);
        setSegments(capitalized);
        triggerAutoSave(capitalized, true);
        onNotify('success', 'İçe Aktarıldı & Kaydedildi (Import) 📥', `${importedSegments.length} satır söz ve süreler yüklendi ve SQLite veritabanına kalıcı olarak kaydedildi.`);
      } else {
        onNotify('warning', 'Dosya Boş', 'Dosyada geçerli şarkı sözü satırı bulunamadı.');
      }
    } catch (err: any) {
      onNotify('error', 'İçe Aktarma Hatası', err.message || 'Dosya okunamadı.');
    } finally {
      if (importFileInputRef.current) importFileInputRef.current.value = '';
    }
  };

  // Playback Controls
  const toggleMasterPlay = () => {
    setShowListeningReview(false);
    stopWordPreview();
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      wordPreviewEndRef.current = null;
      linePreviewEndRef.current = null;
      setActivePlayingWord(null);
      setActivePlayingIndex(null);
    } else {
      // Clear word or line preview limits when master play is clicked so entire song plays continuously
      loopLineRef.current = null;
      setLoopLineIndex(null);
      if (editedPlaybackStartRef.current !== null) {
        audioRef.current.currentTime = editedPlaybackStartRef.current;
        setCurrentTime(editedPlaybackStartRef.current);
        if(isLiveSyncMode&&liveGesture==='tap')liveCaptureRef.current={index:liveSyncIndex,start:editedPlaybackStartRef.current};
        editedPlaybackStartRef.current = null;
      }
      wordPreviewEndRef.current = null;
      linePreviewEndRef.current = null;
      setActivePlayingWord(null);
      audioRef.current.play().catch(() => {});
    }
  };

  const stepCurrentTime = (delta: number) => {
    editedPlaybackStartRef.current = null;
    stopWordPreview();
    if (!audioRef.current) return;
    const newT = Math.max(0, Math.min(duration, audioRef.current.currentTime + delta));
    audioRef.current.currentTime = newT;
    setCurrentTime(newT);
    if(isLiveSyncMode&&liveGesture==='tap')liveCaptureRef.current={index:liveSyncIndex,start:newT};
  };

  const seekTo = (targetSec: number) => {
    liveCaptureRef.current=null;setIsSpacePressed(false);
    editedPlaybackStartRef.current = null;
    stopWordPreview();
    if (!audioRef.current) return;
    const clamped = Math.max(0, Math.min(duration || 9999, targetSec));
    audioRef.current.currentTime = clamped;
    setCurrentTime(clamped);
    // A live seek selects the new row start now, not on the next Space press.
    if(isLiveSyncMode&&liveGesture==='tap')liveCaptureRef.current={index:liveSyncIndex,start:clamped};
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || duration <= 0) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const fraction = Math.max(0, Math.min(1, clickX / rect.width));
    seekTo(fraction * duration);
  };

  const handleTimelineMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || duration <= 0) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const moveX = e.clientX - rect.left;
    const fraction = Math.max(0, Math.min(1, moveX / rect.width));
    setHoverTime(fraction * duration);
  };

  const playLine = (index: number) => {
    setShowListeningReview(false);
    editedPlaybackStartRef.current = null;
    stopWordPreview();
    if (!audioRef.current || !segments[index]) return;
    const seg = rowPlaybackRange(segments[index]);
    // A loop on another row must not seek away from this row during playback.
    if (loopLineIndex !== index) {
      loopLineRef.current = null;
      setLoopLineIndex(null);
    }

    if (activePlayingIndex === index && isPlaying) {
      audioRef.current.pause();
      setActivePlayingIndex(null);
      linePreviewEndRef.current = null;
      return;
    }

    wordPreviewEndRef.current = null;
    setActivePlayingWord(null);

    // If loop is not active, set auto-stop at line end (+ 0.05s buffer)
    if (loopLineIndex !== index) {
      linePreviewEndRef.current = seg.end;
    } else {
      linePreviewEndRef.current = null;
    }

    audioRef.current.currentTime = seg.start;
    setCurrentTime(seg.start);
    audioRef.current.play().catch(() => {});
    setActivePlayingIndex(index);
  };

  const playRow = (index: number) => {
    setShowListeningReview(false);
    playLine(index);
  };

  const stepSegmentTime = (index: number, field: 'start' | 'end', delta: number) => {
    setSegments((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      const currentVal = Number(next[index][field]) || 0;
      const newVal = Math.max(0, Number((currentVal + delta).toFixed(3)));
      const updated = { ...next[index], [field]: newVal };
      const s = Number(updated.start) || 0;
      const e = Number(updated.end) || (s + 2.0);
      updated.words = fitWordsToSegmentRange(
        updated.words || [],
        s,
        Math.max(s + 0.1, e),
        updated.text || ''
      );
      next[index] = updated;
      triggerAutoSave(next, true);
      return next;
    });
  };

  const setPlayheadToSegment = (index: number, field: 'start' | 'end') => {
    const cur = Number((wordPlayerRef.current?.playing ? wordPlayerRef.current.currentTime : (audioRef.current?.currentTime || 0)).toFixed(3));
    setSegments((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      const updated = { ...next[index] };

      if (field === 'start') {
        updated.start = cur;
        // Automatically set end time to at least start + 15.0s
        updated.end = Math.max(updated.end, cur + 0.001);
      } else {
        updated.end = cur;
      }

      const s = Number(updated.start) || 0;
      const e = Number(updated.end) || (s + 2.0);
      updated.words = fitWordsToSegmentRange(
        updated.words || [],
        s,
        Math.max(s + 0.1, e),
        updated.text || ''
      );
      next[index] = updated;

      triggerAutoSave(next, true);
      return next;
    });

    if (field === 'start') {
      onNotify('info', 'Başlangıç Ayarlandı ⏱️', `Satır başlangıcı ${formatPrecisionTime(cur)} olarak güncellendi. Kelime zamanları korundu.`, 2400);
    } else if (field === 'end' && index < segments.length - 1) {
      onNotify('info', 'Bitiş Ayarlandı', `Satır bitişi ${formatPrecisionTime(cur)} olarak güncellendi. Sonraki satır korundu.`, 2200);
    } else {
      onNotify('info', 'Zaman Ayarlandı', `Bitiş zamanı ${formatPrecisionTime(cur)} olarak güncellendi.`, 1800);
    }
  };

  const toggleLoopLine = (index: number) => {
    setShowListeningReview(false);
    if (loopLineIndex === index) {
      setLoopLineIndex(null);
    } else {
      setLoopLineIndex(index);
      if (segments[index]) {
        seekTo(rowPlaybackRange(segments[index]).start);
        if (audioRef.current && !isPlaying) {
          audioRef.current.play().catch(() => {});
        }
      }
    }
  };

  const formatPrecisionTime = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00.000';
    const ms = Math.round(seconds * 1000);
    return `${Math.floor(ms / 60000).toString().padStart(2, '0')}:${Math.floor(ms / 1000 % 60).toString().padStart(2, '0')}.${(ms % 1000).toString().padStart(3, '0')}`;
  };

  const reviewAllWithAI = async () => {
    const requestId=++lyricsRequestRef.current;
    stopStudioPlayback();
    setLoadingLyrics(true);setLyricsProgress('Gemini tüm satırları inceliyor...');
    stopWordPreview();audioRef.current?.pause();
    try{
      const snapshot=structuredClone(segments);
      flushPendingSave();await saveToDatabase(snapshot,false);
      const result=await api.reviewLyricsAI(vocalStem||instStem,snapshot,setLyricsProgress);
      if(requestId!==lyricsRequestRef.current)return;
      if(JSON.stringify(segmentsRef.current)!==JSON.stringify(snapshot))throw Error('İnceleme sırasında düzenlemeler değişti; yeni düzenlemeniz taslakta korundu.');
      if(result.revision!==undefined)lyricRevisionsRef.current[vocalStem||instStem]=result.revision;
      loadSegments(result.segments);
      onNotify('success','AI incelemesi tamamlandı',`${result.ai_report.checked} satır incelendi, ${result.ai_report.changed} satır düzeltildi. Sesle doğrulanamayan ${result.ai_report.rejected} öneri uygulanmadı.`);
    }catch(error){onNotify('error','AI düzeltmesi uygulanamadı',error instanceof Error?error.message:'Mevcut sözler korundu.');}
    finally{if(requestId===lyricsRequestRef.current)setLoadingLyrics(false);}
  };

  const extractWithGemini = async () => {
    const requestId=++lyricsRequestRef.current;
    stopStudioPlayback();
    setLoadingLyrics(true);setLyricsProgress('Gemini vokal kaydını dinliyor...');setAITranscriptDraft(null);
    stopWordPreview();audioRef.current?.pause();
    try{
      const result=await api.transcribeAudioAI(vocalStem||instStem,setLyricsProgress);
      if(requestId!==lyricsRequestRef.current)return;
      setAITranscriptDraft(result.segments.map(row=>row.text).join('\n')||'Bu kayıtta anlaşılır söz bulunamadı.');
      onNotify('info','Gemini taslağı hazır','Kayıtlı sözler değiştirilmedi. Taslağı dinleyerek karşılaştırın.');
    }catch(error){onNotify('error','Gemini söz çıkaramadı',error instanceof Error?error.message:'Kayıtlı sözler korundu.');}
    finally{if(requestId===lyricsRequestRef.current)setLoadingLyrics(false);}
  };

  const [prepareInBackground,setPrepareInBackground]=useState(false);
  const [preparationStatus,setPreparationStatus]=useState('');
  const preparationRef=useRef<Promise<unknown>|null>(null);
  const attemptedPreparation=useRef('');
  const videoPayload=(rows:LyricSegment[])=>({
    inst_file:instStem,timing_file:vocalStem||instStem,segments:videoSegments(rows),
    title,artist,header_text:headerPrefix,show_header:showHeader,aspect_ratio:aspectRatio,
    design:designRef.current,quality:videoQuality,theme,
  });
  const [exportsList,setExportsList]=useState<SavedRender[]>([]);
  const [historyError,setHistoryError]=useState(false);
  const [checkingHistory,setCheckingHistory]=useState(false);
  const historyPanel=useRef<HTMLDivElement>(null);
  const historyQuery=new URLSearchParams({project:instStem,artist,title}).toString();
  const readHistory=async(signal?:AbortSignal):Promise<SavedRender[]>=>{
    const res=await backendFetch('/api/karaoke/render-history?'+historyQuery,{signal,cache:'no-store'});
    if(!res.ok)throw Error('Render geçmişi alınamadı.');
    return res.json();
  };
  useEffect(()=>{
    setExportsList([]);
    setHistoryError(false);
    if(!isOpen||activeTab!=='video'||rendering)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      readHistory(controller.signal).then(rows=>{
        if(!controller.signal.aborted)setExportsList(rows);
      }).catch(()=>{if(!controller.signal.aborted)setHistoryError(true)});
    },250);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[historyQuery,isOpen,activeTab,rendering]);
  const requestRender=async()=>{
    if(rendering||checkingHistory)return;
    const panel=historyPanel.current;
    setCheckingHistory(true);
    try{
      const rows=await readHistory();
      if(!panel||panel!==historyPanel.current||panel.dataset.query!==historyQuery)return;
      setExportsList(rows);
      setHistoryError(false);
      if(rows.length&&!window.confirm(rows.length+' kayıtlı video bulundu. En yenisi:\n'+rows[0].file+'\n\nMevcut videoyu kullanmak için İptal’e basın. Güncel ayarlarla render işlemine devam edilsin mi?')){
        panel.scrollIntoView({block:'start'});
        return;
      }
    }catch{
      if(!panel||panel!==historyPanel.current||panel.dataset.query!==historyQuery)return;
      setHistoryError(true);
      if(!window.confirm('Önceki videolar kontrol edilemedi. Yine de render başlatılsın mı?'))return;
    }finally{setCheckingHistory(false)}
    await handleGenerateVideo();
  };
  const handleGenerateVideo = async () => {
    if(coverLoading)return;
    if (segments.length === 0) {
      onNotify('warning', 'Söz Eksik', 'Lütfen en az bir şarkı sözü satırı ekleyin.');
      return;
    }

    const issues = renderTimingIssues(videoSegments(segments));
    if (issues.length) { onNotify("warning", "Önce kelime zamanlarını hizalayın", issues.slice(0, 3).join(" / ")); return; }
    stopWordPreview();
    if (audioRef.current) audioRef.current.pause();
    stopStudioPlayback();
    setRendering(true);
    setRenderStatusMsg('GPU render için sahne hazırlanıyor…');
    setVideoRenderError('');
    setVideoUrl(null);
    const videoRequest=++videoRequestRef.current;
    try {
      const finalizedSegments = structuredClone(segments);
      flushPendingSave();
      await saveToDatabase(finalizedSegments, false);

      if(videoRequest!==videoRequestRef.current)return;
      if(preparationRef.current){
        setRenderStatusMsg('GPU · Hazırlanan bölümler bekleniyor…');
        await preparationRef.current;
      }
      if(videoRequest!==videoRequestRef.current)return;
      const res = await api.generateKaraokeVideo({
        ...videoPayload(finalizedSegments),
        cover_image: coverImage||undefined,
      }, (msg) => {
        if(videoRequest===videoRequestRef.current)setRenderStatusMsg(msg);
      });

      if(videoRequest!==videoRequestRef.current)return;
      if (res.download_url) {
        setVideoPlaybackFailed(false);
        setVideoUrl(res.download_url);
        setRenderHeading({artist,song:title});
        setVideoFilename(res.video_file || 'karaoke_video_1080p.mp4');
        setActiveTab('video');
        onNotify('success', '🎬 1080p Karaoke Videosu Hazır!', 'Videonuz başarıyla oluşturuldu.');
      }
    } catch (err: any) {
      if(videoRequest!==videoRequestRef.current)return;
      const message=err.message||'Karaoke videosu oluşturulamadı.';
      setVideoRenderError(message);
      onNotify('error','Render başarısız',message);
    } finally {
      if(videoRequest===videoRequestRef.current)setRendering(false);
      if(videoRequest===videoRequestRef.current)setRenderStatusMsg('GPU · 1080p60 video işleniyor…');
    }
  };

  const syncIssues = timingIssues(segments);
  const inferredWordCount = segments.reduce((count, row) => count + (row.words || []).filter(word => word.timing_source === 'repeat_inferred').length, 0);
  const archivedRepeatCount = segments.reduce((count,row)=>count+(row.repeat_cleanup?.length||0),0);
  const renderErrors = renderTimingIssues(videoSegments(segments));
  const preparationKey=isOpen&&activeTab==='video'&&prepareInBackground&&!loadingLyrics&&segments.length&&!renderErrors.length
    ?JSON.stringify(videoPayload(segments)):'';
  useEffect(()=>{
    if(!preparationKey||rendering||preparationRef.current||attemptedPreparation.current===preparationKey)return;
    const timer=window.setTimeout(()=>{
      attemptedPreparation.current=preparationKey;
      setPreparationStatus('GPU · Bölümler hazırlanıyor…');
      preparationRef.current=api.generateKaraokeVideo({...JSON.parse(preparationKey),prepare_only:true})
        .then(()=>setPreparationStatus('Video bölümleri hazır'))
        .catch(()=>setPreparationStatus('Hazırlık tamamlanamadı'))
        .finally(()=>{preparationRef.current=null;});
    },7000);
    return()=>window.clearTimeout(timer);
  },[preparationKey,preparationStatus,rendering]);

  if (!isOpen || !mounted) return null;

  const currentSyncSegment = segments[liveSyncIndex];

  const backgroundTask = backgroundLyricsTasks[0];
  const taskMessage = rendering ? renderStatusMsg : bulkBindingStatus ||
    (loadingLyrics ? lyricsProgress : backgroundTask?.message) || 'Stüdyoyu aç';
  const taskProgress = loadingLyrics ? lyricsProgressPercent : backgroundTask?.progress;

  return createPortal(
    <>
    {minimized && (
      <div className="fixed bottom-4 right-4 z-[99999] max-w-[calc(100vw-2rem)]">
        <button type="button" onClick={() => setMinimized(false)}
          className="karaoke-action flex max-w-full items-center gap-3 rounded-xl border-white/15 !bg-[#211d2d] px-4 py-3 text-left shadow-2xl"
          aria-label="Karaoke Stüdyosu’nu geri aç">
          <Video size={18} className="shrink-0 text-indigo-300" />
          <span className="min-w-0">
            <span className="block font-semibold text-white">Karaoke Stüdyosu</span>
            <span className="block truncate text-xs text-zinc-300" role="status">{taskMessage}</span>
          </span>
          {typeof taskProgress === 'number' && <span className="shrink-0 text-indigo-200">%{Math.round(taskProgress)}</span>}
        </button>
      </div>
    )}
    <div ref={studioSurface} inert={minimized} style={minimized ? {display: 'none'} : undefined} className="fixed inset-0 z-[99999] flex items-center justify-center p-1.5 sm:p-3 bg-[#050608]/95 backdrop-blur-2xl animate-fade-in">
      <div className="relative w-full max-w-[1840px] bg-[#1b1823] border border-white/10 rounded-[22px] shadow-2xl overflow-hidden flex flex-col h-[97dvh] max-h-[97dvh]">
        {/* Modal Header */}
        <div className="px-5 sm:px-8 py-3 shrink-0 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-400/10 text-indigo-300 border border-indigo-400/15">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold font-outfit text-white tracking-tight">
                  Karaoke Stüdyosu
                </h3>
                <span className="text-[9px] font-bold font-mono text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/20">
                  1080P HD
                </span>
              </div>
              <p className="text-xs text-zinc-400 truncate max-w-[55vw] sm:max-w-md">
                Enstrümantal: <span className="text-slate-200 font-bold">{instStem}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
          <button type="button" onClick={minimizeStudio} className="karaoke-action"
            aria-label="Simge durumuna küçült" title="Simge durumuna küçült">
            <span aria-hidden="true" className="text-lg leading-none">−</span>
          </button>
          <button type="button" onClick={()=>window.dispatchEvent(new Event('uvr-restart-request'))}
            className="karaoke-action" title="Çalışmayı kaydet, derle ve uygulamayı yeniden başlat">
            <RotateCcw size={16}/><span>Restart</span>
          </button>
          <button
            onClick={() => {
              if (audioRef.current) audioRef.current.pause();
              onClose();
            }}
            className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          </div>
        </div>

        <nav aria-label="Karaoke adımları" className="grid grid-cols-3 gap-3 shrink-0 border-b border-white/[0.06] px-5 py-2 sm:px-8">
          {([{key: 'verify', label: 'Sözleri doğrula', detail: 'Metni bul ve düzenle'}, {key: 'lyrics', label: 'Senkronu kontrol et', detail: 'Dinle ve kelimeleri ayarla'}, {key: 'video', label: 'Videoyu oluştur', detail: 'Görünümü seç ve indir'}] as const).map((step, index) => (
            <button key={step.key} type="button" aria-current={activeTab === step.key ? 'step' : undefined} onClick={() => {setActiveTab(step.key); setShowAdvancedTools(false); if(step.key==='video'){audioRef.current?.pause();stopWordPreview();liveCaptureRef.current=null;setIsLiveSyncMode(false);}}} className={cn('flex items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors', activeTab === step.key ? 'bg-white/[0.06] text-indigo-200 ring-1 ring-white/10' : 'text-zinc-400 hover:bg-white/5 hover:text-slate-200')}>
              <span className={cn('hidden h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold sm:flex', activeTab === step.key ? 'bg-indigo-400 text-slate-950' : 'bg-white/5')}>{index + 1}</span>
              <span><span className="block text-xs font-semibold sm:text-sm"><span className="sm:hidden">{index + 1}. </span>{step.label}</span><span className="sr-only">{step.detail}</span></span>
            </button>
          ))}
        </nav>
        {activeTab !== 'video' && <div className="karaoke-toolbar shrink-0 border-b border-white/[0.07] bg-[#211d2b]/60 px-4 py-4 sm:px-6">
          <div className="mb-4 flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-300/10 text-violet-300"><Languages size={19}/></span>
            <div>
              <h4 className="text-base font-semibold text-slate-100">{activeTab === 'verify' ? 'Önce doğru sözler.' : 'Her kelime, kendi zamanında.'}</h4>
              <p className="mt-1 text-xs text-slate-400">{activeTab === 'verify' ? 'Sözleri bul, karşılaştır ve sesle eşleştir.' : 'Kelimeleri dinle, zamanlarını kontrol et ve düzenle.'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-400">Senkron dili</span>
              <StudioSelect aria-label="Senkron dili" value={alignmentLanguage} onValueChange={selectAlignmentLanguage} disabled={loadingLyrics || !!bulkBindingStatus} className="min-w-52">
                <option value="auto">Otomatik · TR / KU / AZ / EN / RU</option>
                <option value="tr">Türkçe</option>
                <option value="kmr">Kürtçe (Kurmancî)</option>
                <option value="az">Azərbaycan dili (Azerbaycanca)</option>
                <option value="en">English (İngilizce)</option>
                <option value="ru">Русский (Rusça)</option>
              </StudioSelect>
            </div>
            <button disabled={loadingLyrics || !!bulkBindingStatus || !segments.some(s=>s.text.trim()&&!isInstrumentalRow(s))} onClick={()=>void alignSuppliedLyrics()} className="karaoke-action karaoke-action-primary">{loadingLyrics?<Loader2 size={16} className="animate-spin"/>:<Wand2 size={16}/>} {loadingLyrics ? 'İşleniyor…' : 'Otomatik senkronla ve bağla'}</button>
            <button type="button" disabled={loadingLyrics||!!bulkBindingStatus||isLiveSyncMode} aria-expanded={!!smartQuery}
              onClick={()=>setSmartQuery(smartQuery?null:{title:title.slice(0,128),artist:artist==='UVR5 AI Studio'?'':artist.slice(0,128)})}
              className="karaoke-action karaoke-action-selected"><Sparkles size={16}/>Smart Lyrics Pro</button>
            <button disabled={loadingLyrics || !!bulkBindingStatus || !segments.length} onClick={()=>void bindEveryRow()} className="karaoke-action"><Radio size={16}/>{bulkBindingStatus || 'Tüm satırların ses parçalarını bağla'}</button>
            {activeTab==='lyrics'&&<button disabled={loadingLyrics||!!bulkBindingStatus||!segments.length} onClick={()=>showListeningReview?setShowListeningReview(false):openListeningReview()} className={cn('karaoke-action',showListeningReview&&'karaoke-action-selected')}>Dinleme kontrolü</button>}
            {activeTab==='verify'&&<button disabled={loadingLyrics} onClick={()=>setShowReferenceModal(true)} className="karaoke-action"><Database size={16}/>Sözleri bul ve karşılaştır</button>}
            <button aria-expanded={showAdvancedTools} aria-controls="karaoke-tools" onClick={() => setShowAdvancedTools(!showAdvancedTools)} className={cn('karaoke-action',showAdvancedTools && 'karaoke-action-selected')}><Sliders size={16}/>Diğer araçlar <ChevronDown className={cn('h-3.5 w-3.5 transition-transform',showAdvancedTools && 'rotate-180')}/></button>
            <button disabled={cancellingAllTasks} onClick={()=>void cancelAllTasks()} className="karaoke-action karaoke-action-danger sm:ml-auto">{cancellingAllTasks?<Loader2 size={15} className="animate-spin"/>:<X size={15}/>} {cancellingAllTasks?'Sonlandırılıyor…':'Tüm görevleri sonlandır'}</button>
          </div>
        </div>}
        {activeTab!=='video'&&smartQuery&&!loadingLyrics&&<div className="shrink-0 border-b border-violet-300/15 bg-violet-400/5 px-6 py-3 text-xs text-zinc-300">
          <div className="flex flex-wrap items-end gap-3">
            {(['artist','title'] as const).map(field=><label key={field} className="flex-1 basis-44">{field==='artist'?'Sanatçı':'Şarkı adı'}
              <input value={smartQuery[field]} maxLength={128} className="mt-1 block w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-sm text-white" onChange={e=>setSmartQuery({...smartQuery,[field]:e.target.value})}/>
            </label>)}
            <button type="button" disabled={!smartQuery.title.trim()||!vocalStem||vocalStem===instStem||!!bulkBindingStatus||isLiveSyncMode} className="karaoke-action karaoke-action-primary" onClick={()=>void alignSuppliedLyrics(smartQuery)}>Bul, doğrula ve bağla</button>
          </div>
          <p className="mt-2">{!vocalStem||vocalStem===instStem?'Ayrı vokal ve enstrüman kanalları gerekli.':'Sanatçı ve şarkı adı 23 kaynakta aranır. Ses bilgisayarda kalır. Yalnızca seçilen sürüm hizalanır.'}</p>
        </div>}
        {activeTab!=='video'&&smartReport&&!loadingLyrics&&<details className="max-h-44 shrink-0 overflow-auto border-b border-violet-300/15 bg-violet-400/5 px-6 py-3 text-xs text-zinc-300">
          <summary className="cursor-pointer font-semibold text-violet-200">Smart Lyrics Pro · {lyricNames[smartReport.selected]} · {smartReport.ranking.length}/{smartReport.scanned} kaynak karşılaştırıldı · {smartReport.added.length} satır tamamlandı {smartReport.terminal_cut>0&&`· Son nakaratta ${smartReport.terminal_cut} satır ses bitiminden dolayı atlandı`} · Puanları göster</summary>
          <p className="my-2">Puan, {smartReport.heard} tanınan kelimeyle sıralı metin uyumunu ölçer. Doğruluk yüzdesi değildir. {smartReport.errors.length} kaynak aramaya yanıt veremedi.</p>
          {smartReport.ranking.map(row=><p key={row.source} className="border-t border-white/10 py-1">{lyricNames[row.source]} · {row.score}/100 · {row.matched}/{row.words} kelime eşleşti · {row.weak}/{row.lines} satırda düşük uyum · {row.missing} vokal kelimesi eşleşmedi</p>)}
        </details>}
        {alignmentError&&<div role="alert" className="shrink-0 border-b border-rose-400/20 bg-rose-400/10 px-6 py-3 text-sm text-rose-200">Senkron tamamlanamadı: {alignmentError}</div>}
        {archivedRepeatCount > 0 && <div role="status" className="shrink-0 border-b border-sky-300/15 bg-sky-400/5 px-6 py-2 text-xs text-sky-200 flex items-center justify-between gap-3">
          <span>{archivedRepeatCount} fazladan tekrar satırı ayrıldı. Bu satırların arasında ayrı bir ses aralığı bulunamadı; eşleşen nakarat korundu.</span>
          <button disabled={loadingLyrics||!!bulkBindingStatus} className="shrink-0 underline disabled:opacity-40" onClick={()=>{commitSegments(restoreArchivedRepeats(segmentsRef.current));setBulkBindingProblems([]);}}>Ayrılan tekrarları geri getir</button>
        </div>}
        {activeTab === 'lyrics' && inferredWordCount > 0 && <div role="status" className="shrink-0 border-b border-sky-300/15 bg-sky-400/5 px-6 py-2 text-xs text-sky-200">
          {inferredWordCount} kelimenin süresi aynı şarkıdaki tekrarlardan tahmin edildi. “Tahmini” etiketli kelimeler videoda renklenir; süreleri dinleyerek değiştirebilirsin.
        </div>}
        {activeTab === 'lyrics' && (renderErrors.length > 0 || syncIssues.length > 0) && <div role="status" className="flex items-center justify-between gap-3 border-b border-white/5 bg-amber-400/5 px-6 py-2 text-xs text-amber-200">
          <span>{renderErrors.length ? `${renderErrors.length} zamanlama sorunu · ${renderErrors[0]}` : `${syncIssues.length} dinleme kontrolü bekliyor; video oluşturabilirsin. Süresi bulunamayan kelimeler beyaz kalır, bağlı kelimeler zamanında renklenir.`}</span>
          <div className="flex shrink-0 items-center gap-3"><button className="rounded border border-emerald-300/40 bg-emerald-400/10 px-2 py-1 font-semibold text-emerald-100 hover:bg-emerald-400/20" disabled={loadingLyrics||!!bulkBindingStatus} onClick={openListeningReview}>Dinleyerek kontrol et</button><button className="underline underline-offset-4" onClick={() => {
            const target = timingIssueTarget(renderErrors[0] || syncIssues[0]);
            if (target && segments[target.row]) {setExpandedWordRow(target.row); setSelectedWordIndex(target.word); rowRefs.current[target.row]?.scrollIntoView({block: 'center', behavior: 'smooth'});}
          }}>İlk uyarıya git</button></div>
        </div>}

        {activeTab==='lyrics'&&showListeningReview&&<KaraokeListeningReview rows={segments} source={vocalStem||instStem} duration={duration}
          disabled={loadingLyrics||!!bulkBindingStatus||isLiveSyncMode} onClose={()=>setShowListeningReview(false)}
          onApprove={(snapshot,target,start,end)=>{
            const next=approveListeningReview(segmentsRef.current,snapshot,target,start,end,duration);
            commitSegments(next,true);
          }}/>}

        {activeTab !== 'video' && bulkBindingProblems.length>0 && <details className="shrink-0 border-b border-amber-400/15 px-6 py-2 text-xs text-amber-200"><summary className="cursor-pointer">{bulkBindingProblems.length} satır bağlanamadı · Ayrıntıları göster</summary><ul className="mt-2 max-h-28 overflow-y-auto space-y-1">{bulkBindingProblems.map(problem=>{
          const rowNumber=Number(/^Satır\s+(\d+)\s*:/i.exec(problem)?.[1]);
          const rowIndex=Number.isSafeInteger(rowNumber)&&rowNumber>0?rowNumber-1:-1;
          return <li key={problem}><button type="button" disabled={rowIndex<0||!segments[rowIndex]} onClick={()=>{
            if(rowIndex<0||!segments[rowIndex])return;
            setLiveSyncIndex(rowIndex);setExpandedWordRow(rowIndex);
            requestAnimationFrame(()=>rowRefs.current[rowIndex]?.scrollIntoView({block:'center',behavior:'smooth'}));
          }} className="w-full rounded px-1 py-0.5 text-left hover:bg-indigo-300/10 hover:text-indigo-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-300 disabled:cursor-default disabled:hover:bg-transparent">{problem}</button></li>;
        })}</ul></details>}
        {bulkBindingStatus&&<div role="status" className="shrink-0 flex items-center gap-3 border-b border-purple-400/20 bg-purple-400/10 px-6 py-3 text-sm text-purple-200">
          <Loader2 className="h-4 w-4 animate-spin shrink-0"/><span className="flex-1">{bulkBindingStatus} · Tamamlanan satırlar kaydediliyor.</span>
          <button className="rounded-lg border border-white/20 px-3 py-1.5" onClick={()=>bulkBindingAbort.current?.abort()}>Durdur</button>
        </div>}
        {/* Secondary Action Toolbar (for Lyrics Tab) */}
        {activeTab !== 'video' && showAdvancedTools && (
          <div id="karaoke-tools" role="region" aria-label="Diğer karaoke araçları" className="karaoke-advanced shrink-0 max-h-[36dvh] overflow-y-auto custom-scrollbar border-b border-white/[0.07] bg-[#14121c]/40 px-4 py-4 sm:px-6">
            <div className="grid items-start gap-3 lg:grid-cols-[0.8fr_1.2fr_1.5fr]">
            <div className="karaoke-tool-card space-y-3">
            <h4 className="karaoke-tool-heading"><Radio size={15}/>Canlı zamanlama</h4>
            <button onClick={() => isLiveSyncMode ? setIsLiveSyncMode(false) : (setShowAdvancedTools(false), setActiveTab('lyrics'), startLiveSyncMode(liveSyncIndex))} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200">{isLiveSyncMode ? 'Canlı senkronu kapat' : 'Boşluk tuşuyla canlı senkron'}</button>
            {segments.length > 0 && <button onClick={undoAllLiveSync} className="block rounded-lg border border-rose-400/20 px-3 py-2 text-xs text-rose-200 hover:bg-rose-400/10">Tüm zamanlamaları temizle</button>}
            <button onClick={()=>setShowClearLyrics(true)} disabled={!segments.length||loadingLyrics||!!bulkBindingStatus||clearingLyrics} className="block rounded-lg border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-400/20 disabled:opacity-30">Tüm söz satırlarını sil</button>
            </div>
            {/* Left Group: Whisper AI Controls */}
            <div className="karaoke-tool-card flex content-start items-center flex-wrap gap-2">
              <h4 className="karaoke-tool-heading mb-2 w-full"><Mic2 size={15}/>Sesten sözleri çıkar</h4>
              {/* Whisper AI Model Selector Dropdown */}
              <div className="relative" ref={whisperMenuRef}>
                <button
                  onClick={() => setShowWhisperMenu(!showWhisperMenu)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer"
                  title="Kullanılacak Whisper Yapay Zeka Modelini Seçin"
                >
                  {whisperModel === 'large-v3' ? (
                    <Crown className="w-3.5 h-3.5 text-indigo-400" />
                  ) : (
                    <Zap className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  <span>{whisperModel === 'large-v3' ? 'Large-V3 (Full HQ)' : 'Large-V3-Turbo'}</span>
                  <ChevronDown className="w-3 h-3 opacity-60 ml-0.5" />
                </button>

                {showWhisperMenu && (
                  <KaraokeToolPopover anchor={whisperMenuRef} width={288} onClose={() => setShowWhisperMenu(false)}>
                    <div className="px-2.5 py-1 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                      Whisper Yapay Zeka Modeli
                    </div>
                    <button
                      onClick={() => {
                        setWhisperModel('large-v3');
                        setShowWhisperMenu(false);
                      }}
                      className={cn(
                        'w-full p-2.5 rounded-xl text-left transition-all flex items-start gap-2.5 cursor-pointer',
                        whisperModel === 'large-v3'
                          ? 'bg-indigo-500/15 border border-indigo-500/30 text-white'
                          : 'hover:bg-white/5 text-zinc-200'
                      )}
                    >
                      <Crown className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold">Whisper Large-V3</span>
                          <span className="text-[9px] font-bold bg-indigo-400/20 text-indigo-300 px-1.5 py-0.2 rounded border border-indigo-400/30">
                            FULL HQ
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-0.5 leading-tight">
                          32 Katman • 1.55B Parametre • Tüm sözleri eksiksiz çıkarır
                        </p>
                      </div>
                    </button>

                    <button
                      onClick={() => {
                        setWhisperModel('large-v3-turbo');
                        setShowWhisperMenu(false);
                      }}
                      className={cn(
                        'w-full p-2.5 rounded-xl text-left transition-all flex items-start gap-2.5 cursor-pointer',
                        whisperModel === 'large-v3-turbo'
                          ? 'bg-indigo-500/15 border border-indigo-500/30 text-white'
                          : 'hover:bg-white/5 text-zinc-200'
                      )}
                    >
                      <Zap className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold">Whisper Large-V3-Turbo</span>
                          <span className="text-[9px] font-bold bg-indigo-400/20 text-indigo-300 px-1.5 py-0.2 rounded border border-indigo-400/30">
                            HIZLI
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-0.5 leading-tight">
                          4 Katman • ~4x Hızlı transkripsiyon
                        </p>
                      </div>
                    </button>
                  </KaraokeToolPopover>
                )}
              </div>

              {/* Whisper Language Selector Dropdown */}
              <div className="relative" ref={langMenuRef}>
                <button
                  onClick={() => setShowLangMenu(!showLangMenu)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer"
                  title="Şarkı Sözü Algılama Dilini Değiştirin"
                >
                  <Globe className="w-3.5 h-3.5 text-indigo-400" />
                  <span>
                    {(() => {
                      const activeL = WHISPER_LANGUAGES.find((l) => l.code === selectedLyricsLang);
                      return activeL ? `${activeL.flag} ${activeL.name.split(' (')[0]}` : `🌐 ${selectedLyricsLang}`;
                    })()}
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-60 ml-0.5" />
                </button>

                {showLangMenu && (
                  <KaraokeToolPopover anchor={langMenuRef} width={320} onClose={() => setShowLangMenu(false)}>
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                        Şarkı Sözü Dili (Whisper AI)
                      </span>
                      <span className="text-[9px] text-indigo-400 font-mono">99+ Dil Destekli</span>
                    </div>

                    {/* Search Filter for Languages */}
                    <div className="relative">
                      <input
                        type="text"
                        value={langSearchQuery}
                        onChange={(e) => setLangSearchQuery(e.target.value)}
                        placeholder="Dil ara... (Türkçe, English, 한국어, العربية...)"
                        className="w-full bg-[#14121c]/90 border border-white/10 focus:border-indigo-500/50 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none"
                        autoFocus
                      />
                    </div>

                    {/* Scrollable Language List */}
                    <div className="max-h-64 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                      {WHISPER_LANGUAGES.filter(
                        (l) =>
                          !langSearchQuery ||
                          l.name.toLowerCase().includes(langSearchQuery.toLowerCase()) ||
                          l.native.toLowerCase().includes(langSearchQuery.toLowerCase()) ||
                          l.code.toLowerCase().includes(langSearchQuery.toLowerCase())
                      ).map((langItem) => {
                        const isSelected = selectedLyricsLang === langItem.code;
                        return (
                          <button
                            key={langItem.code}
                            onClick={() => {
                              setSelectedLyricsLang(langItem.code);
                              setShowLangMenu(false);
                              setLangSearchQuery('');
                            }}
                            className={cn(
                              'w-full px-3 py-2 rounded-xl text-left transition-all flex items-center justify-between text-xs cursor-pointer',
                              isSelected
                                ? 'bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 font-bold'
                                : 'hover:bg-white/5 text-zinc-200 font-medium'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-base leading-none">{langItem.flag}</span>
                              <span className="truncate">{langItem.name}</span>
                              {langItem.native !== langItem.name && (
                                <span className="text-[10px] text-zinc-400 truncate font-normal">
                                  ({langItem.native})
                                </span>
                              )}
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0 ml-2" />}
                          </button>
                        );
                      })}
                    </div>
                  </KaraokeToolPopover>
                )}
              </div>

              {/* Re-transcribe Button */}
              <button
                onClick={() => void fetchInitialLyrics(vocalStem || instStem, true, whisperModel, undefined, selectedLyricsLang).catch(() => {})}
                disabled={loadingLyrics}
                title="Seçili dil ve Whisper AI modeli ile şarkı sözlerini sıfırdan baştan analiz et"
                className="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {loadingLyrics ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>AI ile Yeniden Çıkar</span>
              </button>
            </div>

            {/* Right Group: Paste, Import, Export, Add Segment */}
            <div className="karaoke-tool-card flex content-start items-center flex-wrap gap-2">
              <h4 className="karaoke-tool-heading mb-2 w-full"><FolderUp size={15}/>Sözler ve dosyalar</h4>
              <button type="button" disabled={loadingLyrics || !segments.length} onClick={() => setShowReferenceModal(true)} className="rounded-xl border border-indigo-500/40 px-3 py-2 text-xs font-bold text-indigo-300 disabled:opacity-40">Sözleri bul ve doğrula</button>
              <button type="button" disabled={loadingLyrics || !segments.length} onClick={()=>void reviewAllWithAI()} className="rounded-xl border border-violet-400/30 bg-violet-400/10 px-3 py-2 text-xs font-bold text-violet-200 disabled:opacity-40">Gemini ile tüm satırları düzelt</button>
              <button type="button" disabled={loadingLyrics} onClick={()=>void extractWithGemini()} className="rounded-xl border border-violet-400/30 px-3 py-2 text-xs font-bold text-violet-200 disabled:opacity-40">Gemini ile sesten söz çıkar</button>
              {aiTranscriptDraft!==null&&<section className="w-full rounded-xl border border-violet-400/20 bg-violet-400/5 p-4"><div className="mb-2 flex justify-between text-sm"><span>Gemini söz taslağı · kayıtlı sözleri değiştirmez</span><button onClick={()=>setAITranscriptDraft(null)}>Kapat</button></div><textarea aria-label="Gemini söz taslağı" readOnly value={aiTranscriptDraft} className="h-64 w-full rounded-lg bg-black/20 p-3 text-sm"/></section>}
              {/* Paste & Auto-Align Lyrics Button */}
              <button
                onClick={() => setShowPasteModal(true)}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer"
                title="Şarkının gerçek sözlerini yapıştırıp yapay zeka ile otomatik zamanla"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-indigo-400" />
                <span>Söz Yapıştır & Senkronla</span>
              </button>

              {/* Hidden File Input for Importing Lyrics */}
              <input
                ref={importFileInputRef}
                type="file"
                accept=".json,.lrc,.srt,.txt"
                className="hidden"
                onChange={handleImportFile}
              />

              {/* Import Lyrics Button */}
              <button
                onClick={() => importFileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer"
                title="JSON, LRC veya SRT formatındaki söz ve süreleri içe aktar"
              >
                <FolderUp className="w-3.5 h-3.5 text-indigo-400" />
                <span>İçe Aktar</span>
              </button>

              {/* Export Lyrics Dropdown Menu */}
              <div className="relative" ref={exportMenuRef}>
                <button
                  onClick={() => setShowExportMenu(!showExportMenu)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer"
                  title="Şarkı sözlerini ve milisaniye sürelerini JSON, LRC veya SRT olarak dışa aktar / yedekle"
                >
                  <FolderDown className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Dışa Aktar</span>
                  <ChevronDown className="w-3 h-3 opacity-60 ml-0.5" />
                </button>

                {showExportMenu && (
                  <KaraokeToolPopover anchor={exportMenuRef} width={224} onClose={() => setShowExportMenu(false)}>
                    <div className="px-3 py-1.5 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                      Format Seçin (Export)
                    </div>
                    <button
                      onClick={() => handleExport('json')}
                      className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-400 font-mono text-[10px] font-bold">JSON</span>
                        <span>JSON Formatı</span>
                      </div>
                      <span className="text-[10px] text-indigo-400 font-bold bg-indigo-500/10 px-1.5 py-0.5 rounded">Önerilen</span>
                    </button>
                    <button
                      onClick={() => handleExport('lrc')}
                      className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-400 font-mono text-[10px] font-bold">LRC</span>
                        <span>LRC Karaoke</span>
                      </div>
                    </button>
                    <button
                      onClick={() => handleExport('srt')}
                      className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 font-mono text-[10px] font-bold">SRT</span>
                        <span>SRT Altyazı</span>
                      </div>
                    </button>
                  </KaraokeToolPopover>
                )}
              </div>

              {/* Add Segment */}
              <button
                onClick={() => handleAddSegment()}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                title="En başa yeni boş satır ekle"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Satır Ekle</span>
              </button>
            </div>
            </div>
          </div>
        )}

        {/* Tab 1: Interactive Lyric Editor with Pro Studio Timeline Scrubber */}
        {activeTab !== 'video' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Master Precision Audio Player & Timeline Progress Bar (Pinned / Sticky Top) */}
            <div className="px-5 sm:px-8 py-3 bg-[#191621] border-b border-white/5 shrink-0 z-20 space-y-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  {/* Left: Master Play / Rewind / Fast-Forward */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => stepCurrentTime(-2)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 transition-all active:scale-95 text-xs font-bold flex items-center gap-1 border border-white/5"
                      title="2 Saniye Geri Sar"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>-2s</span>
                    </button>

                    <button
                      onClick={toggleMasterPlay}
                      className={cn(
                        "px-4 py-2 rounded-xl font-black text-xs flex items-center gap-2 shadow-lg transition-all active:scale-95",
                        isPlaying
                          ? "bg-indigo-500 hover:bg-indigo-400 text-slate-950 shadow-indigo-500/20"
                          : "bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-400 hover:to-indigo-500 text-slate-950 shadow-indigo-500/20"
                      )}
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" />
                          <span>Durdur</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                          <span>Oynat</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => stepCurrentTime(2)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 transition-all active:scale-95 text-xs font-bold flex items-center gap-1 border border-white/5"
                      title="2 Saniye İleri Sar"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>+2s</span>
                    </button>
                  </div>

                  {/* Center: Audio Source Selection (Vocal vs Instrumental) */}
                  <div className="flex items-center gap-1 bg-[#262230]/90 p-1 rounded-xl border border-white/5">
                    <span className="text-[10px] font-bold text-zinc-400 px-2 uppercase font-mono">Ses:</span>
                    {vocalStem && (
                      <button
                        onClick={() => setActiveAudioSource('vocal')}
                        className={cn(
                          "px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all",
                          activeAudioSource === 'vocal'
                            ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shadow-sm"
                            : "text-zinc-400 hover:text-white"
                        )}
                        title="Söz senkronu yaparken sadece insan sesini net duyun"
                      >
                        <Mic2 className="w-3 h-3" />
                        <span>Vokal (İnsan Sesi)</span>
                      </button>
                    )}
                    <button
                      onClick={() => setActiveAudioSource('inst')}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all",
                        activeAudioSource === 'inst'
                          ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shadow-sm"
                          : "text-zinc-400 hover:text-white"
                      )}
                      title="Müziğin ritmini ve enstrümantal halini dinleyin"
                    >
                      <Music className="w-3 h-3" />
                      <span>Enstrümantal</span>
                    </button>
                  </div>

                  {/* Right: Real-time Millisecond Clock */}
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className="text-indigo-300 font-black text-sm bg-[#14121c] px-3 py-1 rounded-xl border border-indigo-500/30 shadow-inner">
                      ⏱️ {formatPrecisionTime(currentTime)}
                    </span>
                    <span className="text-zinc-400 font-bold">/</span>
                    <span className="text-slate-200 font-bold text-xs">{formatPrecisionTime(duration)}</span>
                  </div>
                </div>

                {/* Interactive Scrubbable Timeline Track */}
                <div
                  ref={progressBarRef}
                  onClick={handleTimelineClick}
                  onMouseMove={handleTimelineMouseMove}
                  onMouseLeave={() => setHoverTime(null)}
                  className="relative w-full h-3 bg-[#14121c]/90 hover:bg-[#14121c] rounded-xl border border-white/15 cursor-pointer overflow-hidden group select-none flex items-center shadow-inner"
                >
                  {/* Active Segment Region Highlight Block on Timeline */}
                  {activePlayingIndex !== null && segments[activePlayingIndex] && duration > 0 && (
                    <div
                      className="absolute top-0 bottom-0 bg-indigo-500/40 border-x-2 border-indigo-400 pointer-events-none z-10"
                      style={{
                        left: `${(segments[activePlayingIndex].start / duration) * 100}%`,
                        width: `${((segments[activePlayingIndex].end - segments[activePlayingIndex].start) / duration) * 100}%`
                      }}
                    />
                  )}

                  {/* Overall Song Playback Progress Fill */}
                  <div
                    className="absolute top-0 bottom-0 left-0 bg-gradient-to-r from-indigo-500/40 via-indigo-500/60 to-indigo-400 pointer-events-none transition-all duration-75"
                    style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
                  />

                  {/* Playhead Needle Line */}
                  <div
                    className="absolute top-0 bottom-0 w-1.5 bg-indigo-300 shadow-[0_0_12px_#f59e0b] pointer-events-none z-20"
                    style={{ left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
                  />

                  {/* Hover Preview Marker & Tooltip */}
                  {hoverTime !== null && duration > 0 && (
                    <>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white/90 pointer-events-none z-30"
                        style={{ left: `${(hoverTime / duration) * 100}%` }}
                      />
                      <div
                        className="absolute -top-7 px-2.5 py-0.5 bg-[#262230] text-indigo-300 text-[10px] font-mono font-bold rounded-lg shadow-xl border border-indigo-500/40 pointer-events-none z-40 transform -translate-x-1/2"
                        style={{ left: `${(hoverTime / duration) * 100}%` }}
                      >
                        {formatPrecisionTime(hoverTime)}
                      </div>
                    </>
                  )}
                </div>

                {/* High-Contrast Timeline Ruler & Time Labels (Cleanly positioned under track) */}
                <div className="flex items-center justify-between px-1 text-[11px] font-mono font-semibold select-none">
                  <span className="text-indigo-300 font-bold bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">00:00.00</span>
                  <span className="text-zinc-200 font-medium">{formatPrecisionTime(duration * 0.25)}</span>
                  <span className="text-slate-200 font-bold bg-white/5 px-2.5 py-0.5 rounded-md border border-white/10">{formatPrecisionTime(duration * 0.5)}</span>
                  <span className="text-zinc-200 font-medium">{formatPrecisionTime(duration * 0.75)}</span>
                  <span className="text-indigo-400 font-bold bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">{formatPrecisionTime(duration)}</span>
                </div>
              </div>

              {/* Smule Live Spacebar HUD Banner */}

            </div>

            {/* Scrollable List of Lyric Rows */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-7 space-y-5 min-h-0 custom-scrollbar">
              {isLiveSyncMode && (
                <div className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-indigo-950/80 via-indigo-950/80 to-slate-950/80 border border-indigo-500/40 shadow-xl shadow-indigo-500/10 space-y-2.5 animate-fade-in">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-indigo-500"></span>
                      </span>
                      <h4 className="text-xs font-black text-indigo-300 tracking-wide uppercase font-mono">
                        Smule Canlı Space Senkronizasyonu
                      </h4>
                      <span className="text-[10px] font-bold text-indigo-400/80 bg-indigo-500/10 px-2 py-0.5 rounded-md border border-indigo-500/20">
                        Satır #{liveSyncIndex + 1} / {segments.length}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleLiveSyncPrev}
                        disabled={liveSyncIndex === 0}
                        className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-bold flex items-center gap-1 disabled:opacity-30 transition-all cursor-pointer"
                        title="Önceki satıra dön ve tekrar kaydet (Backspace)"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>Önceki satır (Backspace)</span>
                      </button>

                      <button onClick={()=>setShowClearLyrics(true)} disabled={!segments.length||loadingLyrics||!!bulkBindingStatus||clearingLyrics} className="rounded-xl border border-rose-400/40 bg-rose-400/10 px-3 py-1 text-xs font-bold text-rose-200 hover:bg-rose-400/20 disabled:opacity-30">Tüm söz satırlarını sil</button>
                      <button onClick={undoAllLiveSync} disabled={!segments.length} title="Sözleri koruyarak tüm satır ve kelime zamanlamalarını temizle" className="rounded-xl border border-rose-400/25 bg-rose-400/10 px-3 py-1 text-xs font-bold text-rose-200 hover:bg-rose-400/20 disabled:opacity-30">Tüm zamanlamaları temizle</button>

                      <button onClick={() => clearAndResumeLiveSyncFromRow(liveSyncIndex)} disabled={!segments.length || segments[liveSyncIndex]?.locked} title="Bu satırın sürelerini ve ses parçalarını sil, bu satırdan canlı senkrona yeniden başla" className="rounded-xl border border-indigo-400/25 bg-indigo-400/10 px-3 py-1 text-xs font-bold text-indigo-200 hover:bg-indigo-400/20 disabled:opacity-30">Bu satırı sıfırla ve tekrar dene</button>

                      <button
                        onClick={handleLiveSyncNext}
                        disabled={liveSyncIndex >= segments.length - 1}
                        className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-bold flex items-center gap-1 disabled:opacity-30 transition-all cursor-pointer"
                        title="Bu satırı atla ve sonrakine geç (Tab / Sağ Ok)"
                      >
                        <span>Atla</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => setIsLiveSyncMode(false)}
                        className="px-2.5 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-bold transition-all border border-rose-500/30 cursor-pointer"
                      >
                        Kapat (Esc)
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-indigo-200">Ses parçası bağlanmış satırlar canlı senkronda değiştirilmez. Enter: canlı senkronu kapat ve oynatmayı durdur.</p>
                  <label className="block text-xs text-indigo-200">Kayıt yöntemi
                    <StudioSelect aria-label="Canlı senkron kayıt yöntemi" value={liveGesture} className="ml-2 rounded bg-[#262230] p-2" onValueChange={value=>{
                      const mode=value as 'tap'|'hold';setLiveGesture(mode);setIsSpacePressed(false);
                      liveCaptureRef.current=mode==='tap'&&audioRef.current?{index:liveSyncIndex,start:audioRef.current.currentTime}:null;
                    }}><option value="tap">Satır bitince bas</option><option value="hold">Başlayınca tut, bitince bırak</option></StudioSelect>
                  </label>
                  {/* Real-time Instructions & Active Line Preview */}
                  <div className={cn(
                    "p-2.5 rounded-xl border transition-all flex items-center justify-between gap-4",
                    isSpacePressed
                      ? "bg-emerald-500/20 border-emerald-500/60 shadow-lg shadow-emerald-500/20"
                      : "bg-black/40 border-indigo-500/30"
                  )}>
                    <div className="flex items-center gap-3">
                      <div className={cn(
                        "w-7 h-7 rounded-xl flex items-center justify-center font-mono font-black text-xs shrink-0 shadow-md",
                        isSpacePressed
                          ? "bg-emerald-400 text-slate-950 animate-pulse"
                          : "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
                      )}>
                        {isSpacePressed ? '🔴' : 'SPACE'}
                      </div>
                      <div>
                        <div className="text-[11px] font-bold text-zinc-400">
                          {isSpacePressed
                            ? 'SÖZ KAYDEDİLİYOR (Başlangıç: ' + formatPrecisionTime(spacePressStartTime || currentTime) + ') -> BİTTİĞİNDE SPACE TUŞUNU BIRAKIN!'
                            : (liveGesture==='tap'?'SATIR BİTİNCE SPACE’E BASIN. İLK BAŞLANGIÇ İÇİN ÖNCE OYNATICIYI KONUMLANDIRIN.':'SÖZ BAŞLADIĞINDA SPACE’E BASILI TUTUN, BİTİNCE BIRAKIN:')}
                        </div>
                        <div className="text-sm font-black text-white mt-0.5">
                          &quot;{currentSyncSegment ? currentSyncSegment.text : 'Söz Kalmadı'}&quot;
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono text-xs">
                      {isSpacePressed ? (
                        <span className="text-emerald-300 font-black text-sm animate-pulse">
                          Kaydediliyor... ⏺️
                        </span>
                      ) : (
                        <span className="text-indigo-300 font-bold">
                          Basılmayı Bekliyor ⏳
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {!loadingLyrics&&backgroundLyricsTasks.length>0&&(
                <div className="mx-6 mt-4 rounded-2xl border border-indigo-400/30 bg-indigo-400/10 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-400" />
                      <p className="truncate text-xs font-bold text-indigo-100">Bu şarkının arka plan söz işlemleri devam ediyor</p>
                    </div>
                    <span className="shrink-0 text-sm font-black tabular-nums text-indigo-300">%{Math.round(backgroundLyricsTasks[0].progress)}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300 transition-[width] duration-500" style={{width:`${backgroundLyricsTasks[0].progress}%`}} /></div>
                  <p className="mt-2 text-xs text-zinc-300">{backgroundLyricsTasks[0].message} · Bu şarkı için {backgroundLyricsTasks.length} işlem kaldı{backgroundLyricsTasks[0].queue_ahead>0?` · Önünde ${backgroundLyricsTasks[0].queue_ahead} işlem var`:' · Şu anda çalışıyor'}</p>
                </div>
              )}
              {loadingLyrics ? (
                <div className="min-h-64 flex flex-col items-center justify-center gap-3 px-6 py-8 text-zinc-400">
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
                  <div className="text-3xl font-black tabular-nums text-indigo-300">%{Math.round(lyricsProgressPercent)}</div>
                  <p className="text-sm font-bold text-center">{lyricsProgress}</p>
                  <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300 transition-[width] duration-500" style={{width:`${lyricsProgressPercent}%`}} />
                  </div>
                  <p className="text-xs font-semibold text-indigo-200">
                    Kuyruk: {lyricsQueue.position}/{lyricsQueue.total}
                    {lyricsQueue.ahead>0?` · Önünde ${lyricsQueue.ahead} işlem var`: ' · Şu anda çalışıyor'}
                    {lyricsQueue.remaining>0?` · Arkasında ${lyricsQueue.remaining} işlem bekliyor`:''}
                  </p>
                  <p className="mt-2 text-xs text-zinc-400">Şarkı baştan sona taranır; dört çözümleme birleştirilir ve şüpheli kelimeler kontrol için işaretlenir.</p>
                  {liveLyricsSegments.length>0&&<div className="mt-3 max-h-72 w-full max-w-4xl space-y-2 overflow-y-auto rounded-2xl border border-indigo-400/20 bg-black/20 p-3">
                    <p className="sticky top-0 bg-[#191722]/95 pb-2 text-xs font-bold text-indigo-300">Anlık bulunan sözler · {liveLyricsSegments.length} satır</p>
                    {liveLyricsSegments.map((row,index)=><div key={row.id||`${row.start}-${index}`} className="flex gap-3 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-left">
                      <span className="shrink-0 font-mono text-[11px] text-indigo-400">{Math.floor(row.start/60).toString().padStart(2,'0')}:{Math.floor(row.start%60).toString().padStart(2,'0')}</span>
                      <span className="text-sm font-semibold text-zinc-100">{row.text}</span>
                    </div>)}
                  </div>}
                </div>
              ) : segments.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center gap-3 text-zinc-400 text-center">
                  <Mic2 className="w-10 h-10 stroke-1 text-indigo-400" />
                  <p className="text-sm font-semibold">Henüz şarkı sözü eklenmedi.</p>
                  <button
                    onClick={() => handleAddSegment()}
                    className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-bold text-xs flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>İlk Satırı Ekle</span>
                  </button>
                </div>
              ) : (
              segments.map((seg, idx) => {
                const nextSeg = segments[idx + 1];
                const isSinging = currentTime >= seg.start && currentTime <= seg.end;
                const isLingering = currentTime > seg.end && (nextSeg ? currentTime < nextSeg.start : currentTime <= seg.end + 2.5);
                const isRowActive = isSinging || isLingering;
                const isLoopingThis = loopLineIndex === idx;
                const isLiveTarget = isLiveSyncMode && liveSyncIndex === idx;
                const hasSustain = (seg.end - seg.start) >= 2.5;

                return (
                  <React.Fragment key={idx}>
                    {/* Breath / Es Pause Indicator between lines */}
                    {idx > 0 && segments[idx - 1] && (seg.start - segments[idx - 1].end) >= 1.5 && (
                      <div className="flex items-center justify-center gap-2 py-1 my-0.5 select-none">
                        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-emerald-500/20 to-transparent" />
                        <span className="text-[10px] font-mono font-bold text-emerald-400/90 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shadow-sm">
                          <span>Ara</span>
                          <span className="text-emerald-300 font-black">{(seg.start - segments[idx - 1].end).toFixed(1)}s</span>

                        </span>
                        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-emerald-500/20 to-transparent" />
                      </div>
                    )}

                    <div
                      ref={(el) => { rowRefs.current[idx] = el; }}
                      onClick={() => {
                        if (isLiveSyncMode) {
                          resumeLiveSyncFromRow(idx);
                        } else {
                          setLiveSyncIndex(idx);
                          const range = rowPlaybackRange(seg);
                          if(range.end > range.start)playLine(idx);
                        }
                      }}
                      className={cn(
                        "relative p-5 sm:p-6 rounded-2xl border transition-colors duration-200 group overflow-hidden cursor-pointer",
                        loadingLyrics && "pointer-events-none opacity-50",
                        isLiveTarget
                          ? isSpacePressed
                            ? "bg-emerald-500/15 border-emerald-400 shadow-xl shadow-emerald-500/20 ring-2 ring-emerald-400/50"
                            : "bg-indigo-500/10 border-indigo-400 shadow-xl shadow-indigo-500/20 ring-2 ring-indigo-400/40"
                          : isSinging
                          ? "bg-[#262230] border-indigo-400/40"
                          : isLingering
                          ? "bg-[#262230]/90 border-indigo-500/30"
                          : activePlayingIndex === idx
                          ? "bg-[#14121c]/90 border-indigo-500/40"
                          : "bg-[#262230] border-white/[0.07] hover:border-white/20"
                      )}
                    >
                      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-zinc-400" onClick={e => e.stopPropagation()}>
                        <button type="button" className="rounded-lg border border-violet-300/25 px-3 py-1 text-violet-200" onClick={()=>toggleRowLock(idx)}>{seg.locked?'Kilitli · Kilidi aç':'Satırı kilitle'}</button>
                        <button type="button" className="font-mono text-left hover:text-indigo-200" onClick={() => isLiveSyncMode ? resumeLiveSyncFromRow(idx) : (setLiveSyncIndex(idx), seg.end > seg.start && playLine(idx))}>{String(idx + 1).padStart(2, '0')} <span className="ml-2">{seg.start === 0 && seg.end === 0 ? 'Zamanlama bekliyor' : formatPrecisionTime(seg.start)}</span></button>
                        <button type="button" onClick={() => resumeLiveSyncFromRow(idx)} disabled={loadingLyrics} className="ml-auto rounded-lg border border-indigo-400/25 bg-indigo-400/10 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-400/20 disabled:opacity-40">Buradan canlı senkrona devam et</button>
                        <button type="button" onClick={() => clearRowTiming(idx)} disabled={loadingLyrics || seg.locked} title="Bu satırın sürelerini ve ses parçalarını sil (söz korunur, veritabanına kaydedilir)" className="rounded-lg border border-rose-400/25 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-400/20 disabled:opacity-40">Süreleri temizle</button>
                        <button type="button" onClick={() => clearAndResumeLiveSyncFromRow(idx)} disabled={loadingLyrics || seg.locked} title="Bu satırı sıfırla ve bu satırdan canlı senkrona yeniden başla" className="rounded-lg border border-indigo-400/25 bg-indigo-400/10 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-400/20 disabled:opacity-40">Sıfırla ve buradan devam et</button>
                        {activeTab === 'lyrics' && getSegmentWords(seg).some(w => w.needs_review || w.timing_source === 'estimated') && <button onClick={() => {setExpandedWordRow(idx); setSelectedWordIndex(Math.max(0,getSegmentWords(seg).findIndex(w => w.needs_review || w.timing_source === 'estimated')));}} className="rounded-full border border-indigo-400/20 bg-indigo-400/5 px-2 py-1 text-xs text-indigo-200">Kontrol gerekli</button>}
                      </div>
                      {activeTab === 'lyrics' && <div className="relative z-10 flex flex-wrap gap-x-2.5 gap-y-2 mb-5" onClick={e => e.stopPropagation()}>
                        {getSegmentWords(seg).map((w, wi) => (
                          <button key={wi} type="button" onClick={() => {if(isLiveSyncMode){resumeLiveSyncFromRow(idx);return;}setExpandedWordRow(idx); setSelectedWordIndex(wi); void playWord(idx, wi);}} title={`${w.start.toFixed(3)}–${w.end.toFixed(3)} s${w.timing_source==='repeat_inferred' ? ' · Tahmini: aynı şarkıdaki güvenilir kelime tekrarlarından, komşu sürelerine uyarlanarak hesaplandı; sesle kesin doğrulanmadı.' : w.needs_review ? ' · Zamanlama kontrol edilmeli' : ''}`}
                            className={cn('inline-flex items-baseline rounded-sm text-left text-xl sm:text-2xl leading-relaxed font-semibold text-zinc-200', expandedWordRow === idx && selectedWordIndex === wi && 'underline decoration-indigo-400/60 underline-offset-8')} disabled={loadingLyrics}>
                            <span className="relative inline-block whitespace-pre">
                              <span>{w.word}</span>
                              <span aria-hidden ref={node=>{if(node)fillNodes.current.set(node,{word:w,previous:seg.words?.[wi-1]??segments[idx-1]?.words?.at(-1),next:seg.words?.[wi+1]??nextSeg?.words?.[0]});}} className="pointer-events-none absolute inset-0 text-indigo-400" style={{maskImage:'linear-gradient(transparent,transparent)'}}>{w.word}</span>
                            </span>
                            {w.timing_source==='repeat_inferred' && <span className="ml-1 rounded border border-indigo-300/25 bg-indigo-400/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200">Tahmini</span>}
                          </button>
                        ))}
                      </div>}
                      <div className="relative z-10 flex flex-wrap items-center gap-3">
                        {/* Play Line Button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            playRow(idx);
                          }}
                          className={cn(
                            'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform active:scale-90 shadow-md',
                            (activePlayingIndex === idx || activePlayingWord?.segIdx === idx) && isPlaying
                              ? 'bg-indigo-500 text-slate-950 shadow-indigo-500/30'
                              : 'bg-white/5 hover:bg-indigo-500/20 hover:text-indigo-300 text-zinc-200'
                          )}
                          title="Satırın tamamını dinle"
                        >
                          {(activePlayingIndex === idx || activePlayingWord?.segIdx === idx) && isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>

                        {activeTab === 'lyrics' && expandedWordRow === idx && (
                          <button type="button" onClick={e => { e.stopPropagation(); playLine(idx); }}
                            className="text-xs text-zinc-400 hover:text-indigo-300 px-2 py-2">
                            Satırın tamamını dinle
                          </button>
                        )}

                        {/* Loop Line Toggle */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLoopLine(idx);
                          }}
                          className={cn(
                            'p-2 rounded-xl text-xs font-bold shrink-0 transition-all active:scale-90',
                            isLoopingThis
                              ? 'bg-indigo-500 text-slate-950 shadow-lg shadow-indigo-500/30'
                              : 'bg-white/5 hover:bg-white/10 text-zinc-400'
                          )}
                          title={isLoopingThis ? 'Döngüyü Kapat' : 'Bu satırı sürekli tekrarla (İnce ayar için)'}
                        >
                          <Repeat className="w-3.5 h-3.5" />
                        </button>

                        {/* Precision Timing Inputs & Steppers */}
                        {activeTab === 'lyrics' && expandedWordRow === idx && showAdvancedTools && <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {/* Start Timing Box */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] font-mono text-zinc-400 uppercase font-bold">Başlangıç</span>
                              <button
                                onClick={() => setPlayheadToSegment(idx, 'start')}
                                title="O an çalan süreyi bu satırın başlangıcı yap"
                                className="text-[9px] text-indigo-400 hover:text-indigo-300 font-bold underline cursor-pointer"
                              >
                                ⏱️ Şu Anı Al
                              </button>
                            </div>
                            <div className="flex items-center gap-0.5 bg-[#262230] rounded-lg p-0.5 border border-white/10 focus-within:border-indigo-500 shadow-inner">
                              <button
                                onClick={() => stepSegmentTime(idx, 'start', -0.1)}
                                title="100ms geriye al"
                                className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 hover:text-indigo-400 hover:bg-white/5 rounded active:scale-95"
                              >
                                -0.1
                              </button>
                              <input
                                type="number"
                                step="0.001"
                                placeholder="—" value={seg.start === 0 && seg.end === 0 ? '' : Number(seg.start.toFixed(3))}
                                onChange={(e) => handleSegmentChange(idx, 'start', parseFloat(e.target.value) || 0)}
                                className="w-24 py-2 bg-transparent text-sm font-mono font-bold text-indigo-300 text-center focus:outline-none"
                              />
                              <button
                                onClick={() => stepSegmentTime(idx, 'start', 0.1)}
                                title="100ms ileriye al"
                                className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 hover:text-indigo-400 hover:bg-white/5 rounded active:scale-95"
                              >
                                +0.1
                              </button>
                            </div>
                          </div>

                          <span className="text-slate-600 self-end pb-2 font-bold">-</span>

                          {/* End Timing Box */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] font-mono text-zinc-400 uppercase font-bold">Bitiş</span>
                              <button
                                onClick={() => setPlayheadToSegment(idx, 'end')}
                                title="O an çalan süreyi bu satırın bitişi yap"
                                className="text-[9px] text-indigo-400 hover:text-indigo-300 font-bold underline cursor-pointer"
                              >
                                ⏱️ Şu Anı Al
                              </button>
                            </div>
                            <div className="flex items-center gap-0.5 bg-[#262230] rounded-lg p-0.5 border border-white/10 focus-within:border-indigo-500 shadow-inner">
                              <button
                                onClick={() => stepSegmentTime(idx, 'end', -0.1)}
                                title="100ms geriye al"
                                className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 hover:text-indigo-400 hover:bg-white/5 rounded active:scale-95"
                              >
                                -0.1
                              </button>
                              <input
                                type="number"
                                step="0.001"
                                placeholder="—" value={seg.start === 0 && seg.end === 0 ? '' : Number(seg.end.toFixed(3))}
                                onChange={(e) => handleSegmentChange(idx, 'end', parseFloat(e.target.value) || 0)}
                                className="w-24 py-2 bg-transparent text-sm font-mono font-bold text-indigo-300 text-center focus:outline-none"
                              />
                              <button
                                onClick={() => stepSegmentTime(idx, 'end', 0.1)}
                                title="100ms ileriye al"
                                className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 hover:text-indigo-400 hover:bg-white/5 rounded active:scale-95"
                              >
                                +0.1
                              </button>
                            </div>
                          </div>
                        </div>}

                        {/* Text Input & Sustain Indicator */}
                        <div className="flex flex-1 min-w-[min(100%,460px)] items-center gap-3" onClick={e => e.stopPropagation()}>
                          <label className="flex-1 min-w-0">
                            <span className="block mb-1.5 text-xs font-medium text-zinc-400">Satırı düzenle</span>
                          <input
                            type="text"
                            aria-label={`${idx + 1}. satırın sözlerini düzenle`}
                            disabled={seg.locked}
                            onFocus={()=>{rowTextBaseline.current[seg.id||String(idx)]=structuredClone(seg.words||[]);}}
                            onBlur={()=>{delete rowTextBaseline.current[seg.id||String(idx)];history.current.breakGroup();}}
                            value={seg.text}
                            onChange={(e) => updateLyricInput(e.currentTarget, text=>handleSegmentChange(idx, 'text', text))}
                            className={cn(
                              "w-full px-4 py-3.5 rounded-xl border text-base font-medium placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-all",
                              isLiveTarget
                                ? "bg-[#262230] border-indigo-400 text-indigo-200 font-bold"
                                : isSinging
                                ? "bg-[#262230]/90 border-indigo-500/50 text-indigo-200"
                                : "bg-[#191621] border-white/[0.08] text-white"
                            )}
                            placeholder="Şarkı sözü satırı..."
                          />
                          </label>
                          {hasSustain && activeTab === 'lyrics' && (
                            <span
                              className="text-[10px] font-mono text-indigo-400 bg-indigo-500/15 border border-indigo-500/30 px-2 py-1 rounded-lg font-bold shrink-0 flex items-center gap-1 shadow-sm"
                              title="Satırın görünme süresi; kelime süreleri ayrı olarak korunur."
                            >
                              <span>⏱️ {(seg.end - seg.start).toFixed(1)}s</span>
                              <span className="text-indigo-300 font-black">...</span>
                            </span>
                          )}
                        </div>

                        {activeTab === 'lyrics' && <button type="button" disabled={loadingLyrics} onClick={e=>{
                          e.stopPropagation(); stopWordPreview(); audioRef.current?.pause(); setIsPlaying(false);
                          if(seg.locked){onNotify('warning','Önce satır kilidini aç');return;}setPassageRow({index:idx,original:structuredClone(seg)});
                        }} className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-medium text-zinc-200 hover:bg-white/[0.08]">Ses parçalarını bağla</button>}
                        {/* Row Actions & Word-by-Word Button */}
                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center" onClick={(e) => e.stopPropagation()}>
                          <button
                            disabled={seg.locked}
                            onClick={() => {setActiveTab('lyrics'); setSelectedWordIndex(0); setExpandedWordRow(expandedWordRow === idx ? null : idx);}}
                            className={cn(
                              "px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2 transition-all cursor-pointer shrink-0 border",
                              expandedWordRow === idx
                                ? "bg-indigo-500/20 border-indigo-500/50 text-indigo-300 shadow-md shadow-indigo-500/10"
                                : "bg-white/5 hover:bg-indigo-500/10 hover:border-indigo-500/30 text-zinc-200 hover:text-indigo-200 border-white/10"
                            )}
                            title="Kelimeleri tek tek milisaniyelik sürelerle düzenleyin"
                          >
                            <Type className="w-3.5 h-3.5 text-indigo-400" />
                            <span>{expandedWordRow === idx && activeTab === 'lyrics' ? 'Ayarları kapat' : 'Zaman ayarı'}</span>
                            <ChevronDown className={cn("w-3 h-3 opacity-70 transition-transform duration-200", expandedWordRow === idx && "rotate-180")} />
                          </button>

                          <button
                            onClick={() => handleAddSegment(idx)}
                            className="p-2 rounded-xl bg-white/[0.03] hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                            title="Altına Yeni Satır Ekle"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            disabled={seg.locked}
                            onClick={() => handleDeleteSegment(idx)}
                            className="p-2 rounded-xl bg-white/[0.03] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                            title="Satırı Sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Expandable Word-Level Timing Editor Tray */}
                      {activeTab === 'lyrics' && expandedWordRow === idx && (
                        <div className="relative z-10 mt-3 pt-3 border-t border-white/10 space-y-3 animate-in fade-in" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-between flex-wrap gap-2 text-xs bg-[#262230]/60 p-2.5 rounded-xl border border-white/5">
                            <div className="flex items-center gap-2 text-slate-200 font-bold">
                              <Sparkles className="w-4 h-4 text-indigo-400" />
                              <span>Seçili kelimeyi ayarla</span>
                              <span className="text-[10px] font-mono text-zinc-400 bg-white/5 px-2 py-0.5 rounded border border-white/5">
                                {getSegmentWords(seg).length} Kelime
                              </span>
                            </div>
                            <div className={cn("flex items-center gap-1.5", !showAdvancedTools && "hidden")}>
                              <button
                                onClick={() => distributeWordsEvenly(idx)}
                                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 hover:text-white text-[11px] font-bold border border-white/10 flex items-center gap-1 transition-all cursor-pointer"
                                title="Kelimeleri satır süresine eşit böl"
                              >
                                <span>⚖️ Taslak: Eşit Dağıt</span>
                              </button>
                              <button
                                onClick={() => distributeWordsBySyllables(idx)}
                                className="px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 hover:text-white text-[11px] font-bold border border-indigo-500/30 flex items-center gap-1 transition-all cursor-pointer"
                                title="Kelimeleri hece sayılarına göre akıllıca paylaştır"
                              >
                                <span>✨ Taslak: Heceye Göre</span>
                              </button>
                              <button
                                onClick={() => handleAddWord(idx)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 hover:text-white text-[11px] font-bold border border-emerald-500/30 flex items-center gap-1 transition-all cursor-pointer"
                                title="Satırın sonuna yeni kelime ekle"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Kelime Ekle</span>
                              </button>
                            </div>
                          </div>

                          {/* Word Chips Grid */}
                          <div className="flex flex-wrap gap-2">{getSegmentWords(seg).map((word, wordIndex) => <button key={wordIndex} aria-pressed={selectedWordIndex === wordIndex} onClick={() => setSelectedWordIndex(wordIndex)} className={cn('rounded-lg border px-3 py-2 text-sm', selectedWordIndex === wordIndex ? 'border-indigo-400/40 bg-indigo-400/10 text-indigo-200' : 'border-white/10 text-zinc-400')}>{word.word}</button>)}</div>
                          <div className="w-full max-w-2xl">
                            {getSegmentWords(seg).map((w, wIdx) => {
                              if (wIdx !== selectedWordIndex) return null;
                              const isWordSinging = isPlaying && currentTime >= w.start && currentTime < w.end
                                && (!activePlayingWord || (activePlayingWord.segIdx === idx && activePlayingWord.wordIdx === wIdx));
                              const isThisWordPlaying = activePlayingWord?.segIdx === idx && activePlayingWord?.wordIdx === wIdx && isPlaying;
                              return (
                                <div
                                  key={wIdx}
                                  onClick={(e) => { e.stopPropagation(); void playWord(idx, wIdx); }}
                                  className={cn(
                                    "p-2.5 rounded-xl border transition-all flex flex-col gap-2 shadow-sm cursor-pointer select-none",
                                    isWordSinging
                                      ? "bg-indigo-500/25 border-indigo-400 ring-2 ring-indigo-400/60 shadow-lg shadow-indigo-500/20"
                                      : "bg-[#262230]/90 border-white/10 hover:border-indigo-500/40"
                                  )}
                                >
                                  {/* Word Header with Play, Text Input & Delete */}
                                  <div className="flex items-center justify-between gap-1.5" onClick={(e) => e.stopPropagation()}>
                                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                      <span className="text-[10px] font-mono font-bold text-zinc-400 shrink-0">#{wIdx + 1}</span>
                                      <input
                                        type="text"
                                        value={w.word}
                                        onChange={(e) => updateLyricInput(e.currentTarget, text=>handleWordTextChange(idx, wIdx, text))}
                                        className={cn(
                                          "w-full bg-transparent px-1.5 py-0.5 rounded border border-transparent focus:border-indigo-500/50 text-xs font-black truncate focus:outline-none focus:bg-[#14121c] font-outfit",
                                          isWordSinging ? "text-indigo-200 underline decoration-indigo-400" : "text-white"
                                        )}
                                      />
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        onClick={() => playWord(idx, wIdx)}
                                        className={cn(
                                          "p-1 rounded-lg transition-all active:scale-95 cursor-pointer",
                                          isThisWordPlaying
                                            ? "bg-indigo-500 text-slate-950 shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400"
                                            : "bg-white/5 hover:bg-indigo-500/20 hover:text-indigo-300 text-zinc-400"
                                        )}
                                        title={isThisWordPlaying ? "Kelimeyi Durdur" : "Sadece bu kelimeyi dinle"}
                                      >
                                        {isThisWordPlaying ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3" />}
                                      </button>
                                      <button
                                        onClick={() => {handleDeleteWord(idx, wIdx); setSelectedWordIndex(Math.max(0, wIdx - 1));}}
                                        className="p-1 rounded-lg bg-white/5 hover:bg-rose-500/20 hover:text-rose-400 text-zinc-400 transition-all active:scale-95 cursor-pointer"
                                        title="Bu kelimeyi kaldır"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Start & End Steppers for this Word */}
                                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono" onClick={(e) => e.stopPropagation()}>
                                    {/* Word Start */}
                                    <div className="space-y-0.5">
                                      <div className="flex items-center justify-between text-[9px] text-zinc-400 font-bold px-0.5">
                                        <span>Başla</span>
                                        <button
                                          onClick={() => setPlayheadToWord(idx, wIdx, 'start')}
                                          className="text-indigo-400 hover:text-indigo-300 underline font-bold cursor-pointer"
                                          title="O an çalan süreyi bu kelimenin başlangıcı yap"
                                        >
                                          ⏱️ Al
                                        </button>
                                      </div>
                                      <div className="flex items-center bg-[#14121c] rounded-lg border border-white/10 p-0.5 focus-within:border-indigo-500 shadow-inner">
                                        <button
                                          onClick={() => stepWordTime(idx, wIdx, 'start', -0.05)}
                                          className="px-1 text-zinc-400 hover:text-indigo-300 hover:bg-white/5 rounded active:scale-95"
                                        >
                                          -
                                        </button>
                                        <input
                                          type="number"
                                          step="0.001"
                                          placeholder="—" value={w.start === 0 && w.end === 0 ? '' : Number(w.start.toFixed(3))}
                                          onChange={(e) => handleWordTimeChange(idx, wIdx, 'start', parseFloat(e.target.value) || 0)}
                                          className="w-full bg-transparent py-2 text-center text-indigo-300 font-semibold text-sm focus:outline-none"
                                        />
                                        <button
                                          onClick={() => stepWordTime(idx, wIdx, 'start', 0.05)}
                                          className="px-1 text-zinc-400 hover:text-indigo-300 hover:bg-white/5 rounded active:scale-95"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>

                                    {/* Word End */}
                                    <div className="space-y-0.5">
                                      <div className="flex items-center justify-between text-[9px] text-zinc-400 font-bold px-0.5">
                                        <span>Bitir</span>
                                        <button
                                          onClick={() => setPlayheadToWord(idx, wIdx, 'end')}
                                          className="text-indigo-400 hover:text-indigo-300 underline font-bold cursor-pointer"
                                          title="O an çalan süreyi bu kelimenin bitişi yap"
                                        >
                                          ⏱️ Al
                                        </button>
                                      </div>
                                      <div className="flex items-center bg-[#14121c] rounded-lg border border-white/10 p-0.5 focus-within:border-indigo-500 shadow-inner">
                                        <button
                                          onClick={() => stepWordTime(idx, wIdx, 'end', -0.05)}
                                          className="px-1 text-zinc-400 hover:text-indigo-300 hover:bg-white/5 rounded active:scale-95"
                                        >
                                          -
                                        </button>
                                        <input
                                          type="number"
                                          step="0.001"
                                          placeholder="—" value={w.start === 0 && w.end === 0 ? '' : Number(w.end.toFixed(3))}
                                          onChange={(e) => handleWordTimeChange(idx, wIdx, 'end', parseFloat(e.target.value) || 0)}
                                          className="w-full bg-transparent py-2 text-center text-indigo-300 font-semibold text-sm focus:outline-none"
                                        />
                                        <button
                                          onClick={() => stepWordTime(idx, wIdx, 'end', 0.05)}
                                          className="px-1 text-zinc-400 hover:text-indigo-300 hover:bg-white/5 rounded active:scale-95"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Video Customization & Render */}
        {activeTab === 'video' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 min-h-0 custom-scrollbar">
            <div ref={historyPanel} data-query={historyQuery} className="empty:hidden">
              <YoutubeHistory project={instStem} artist={artist} song={title}/>
              {historyError&&<p role="alert" className="text-sm text-amber-200">Önceki videolar kontrol edilemedi.</p>}
              {exportsList.length>0&&<section className="rounded-2xl border border-violet-300/20 bg-violet-400/5 p-4">
                <h3 className="text-sm font-bold text-violet-100">Kayıtlı videolar · {exportsList.length}</h3>
                <p className="mt-1 text-xs text-zinc-300">Yeniden render almadan izleyebilir, indirebilir veya YouTube’a yükleyebilirsiniz. Son düzenlemeler eski videolarda olmayabilir.</p>
                <div className="mt-3 max-h-52 overflow-y-auto custom-scrollbar divide-y divide-white/10">
                  {exportsList.map(row=><div key={row.file} className="flex flex-wrap items-center gap-3 py-2 text-xs">
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="break-words font-semibold text-white">{row.file}</p>
                      <p className="mt-1 text-zinc-400">{row.matched?'Bu proje':'Ad eşleşmesi'} · {new Date(row.modified*1000).toLocaleString('tr-TR')} · {(row.size/1048576).toFixed(1)} MB
                        {row.width&&` · ${row.width}×${row.height} · ${row.fps} FPS`}
                      </p>
                    </div>
                    <button type="button" className="rounded-xl bg-violet-300 px-4 py-2 font-bold text-zinc-950" onClick={()=>{
                      stopStudioPlayback();
                      setVideoPlaybackFailed(false);
                      setVideoFilename(row.file);
                      setRenderHeading({artist:row.artist,song:row.title});
                      setVideoUrl('/output/'+encodeURIComponent(row.file));
                      requestAnimationFrame(()=>historyPanel.current?.scrollIntoView({block:'start'}));
                    }}>{videoUrl&&videoFilename===row.file?'Seçili':'Videoyu kullan'}</button>
                    <a className="rounded-xl border border-white/15 px-3 py-2 text-violet-200" href={'/output/'+encodeURIComponent(row.file)} download={row.file}>İndir</a>
                  </div>)}
                </div>
              </section>}
            </div>
            {/* Video Preview Player (when rendered) */}
            {videoUrl && (
              <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 space-y-3 animate-fade-in">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <span className="text-xs font-bold text-emerald-300">{videoFilename}</span>
                  </div>
                  <a
                    href={videoUrl}
                    download={videoFilename}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-400 hover:to-indigo-500 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-indigo-500/20 active:scale-95 transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Videoyu İndir (MP4)</span>
                  </a>
                </div>

                <div className="rounded-2xl overflow-hidden border border-white/10 bg-black aspect-video max-h-64 flex items-center justify-center">
                  {videoPlaybackFailed ? <p className="p-4 text-sm text-zinc-200">Tarayıcı MP4’ü oynatamadı. Dosyayı indirip video oynatıcıda açabilirsiniz.</p> : <video src={videoUrl} preload="metadata" onError={()=>setVideoPlaybackFailed(true)} controls className="w-full h-full object-contain" />}
                </div>
                <YoutubePublish key={videoFilename} file={videoFilename} {...renderHeading}/>
              </div>
            )}
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <KaraokeVideoPreview onPlay={()=>{audioRef.current?.pause();stopWordPreview();}} key={instStem} design={design} selected={editingDesign?selectedLayer:null} motionPreview={editingDesign?motionPreview:null} onSelect={setSelectedLayer} onTransform={transformDesign} onCommit={finishDesignDrag} file={instStem} segments={segments} theme={theme} aspectRatio={aspectRatio} header={showHeader ? [[artist.trim(),title.trim()].filter(Boolean).join(' - '),headerPrefix.trim()].filter(Boolean).join(' • ') : ''} />
            <div className="space-y-3">
            <div className="flex gap-2">
              <button type="button" aria-pressed={editingDesign} onClick={()=>setEditingDesign(!editingDesign)} className="flex-1 rounded-xl border border-violet-400/40 bg-violet-400/15 px-3 py-2 text-sm font-semibold text-violet-100 hover:bg-violet-400/25">{editingDesign?'Katman düzenlemeyi kapat':'Tasarımı düzenle'}</button>
              {editingDesign&&<button type="button" disabled={!designUndoCount} onClick={undoDesign} className="rounded-xl border border-white/10 px-3 text-xs text-violet-200 disabled:opacity-30">Geri al</button>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={resetVideoDesign} disabled={rendering||coverLoading}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-40">
                <RotateCcw size={15}/> Tüm tasarımı sıfırla
              </button>
              {resetBackup?.file===designFile&&<button type="button" onClick={undoVideoDesignReset} disabled={rendering||coverLoading}
                className="rounded-lg px-2 py-1 text-xs text-violet-200 underline underline-offset-4 disabled:opacity-40">Sıfırlamayı geri al</button>}
            </div>
            {editingDesign&&<KaraokeLayers design={design} selected={selectedLayer} onSelect={setSelectedLayer} onChange={changeDesign} onPlayMotion={()=>setMotionPreview({id:selectedLayer,started:performance.now()})} onReset={()=>{
              const next={...design,[selectedLayer]:{...layerDefaults(selectedLayer),order:design[selectedLayer]?.order??layerDefaults(selectedLayer).order}};changeDesign(next);
            }}/>}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-3">
              {/* Aspect Ratio Picker */}
              <div className="p-4 rounded-2xl bg-[#14121c]/60 border border-white/10 space-y-3">
                <label className="text-xs font-bold text-zinc-200 flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-indigo-400" />
                  <span>Video formatı</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setAspectRatio('16:9')}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-all flex items-center gap-3',
                      aspectRatio === '16:9'
                        ? 'bg-indigo-500/20 border-indigo-500/50 text-white'
                        : 'bg-white/5 border-white/5 text-zinc-400 hover:text-white'
                    )}
                  >
                    <Monitor className="w-5 h-5 text-indigo-400" />
                    <div>
                      <div className="text-xs font-black">16:9 (Yatay)</div>
                      <div className="text-[10px] text-zinc-400">YouTube</div>
                    </div>
                  </button>

                  <button
                    onClick={() => setAspectRatio('9:16')}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-all flex items-center gap-3',
                      aspectRatio === '9:16'
                        ? 'bg-indigo-500/20 border-indigo-500/50 text-white'
                        : 'bg-white/5 border-white/5 text-zinc-400 hover:text-white'
                    )}
                  >
                    <Smartphone className="w-5 h-5 text-indigo-400" />
                    <div>
                      <div className="text-xs font-black">9:16 (Dikey)</div>
                      <div className="text-[10px] text-zinc-400">Shorts / Reels / TikTok</div>
                    </div>
                  </button>
                </div>
              </div>

              <fieldset className="p-4 rounded-2xl bg-[#14121c]/60 border border-white/10 space-y-2">
                <legend className="px-1 text-xs font-bold text-zinc-200">Video kalitesi · GPU</legend>
                {([
                  {id:'compact',label:'Ekonomik',bitrate:8,seconds:50.1},
                  {id:'high',label:'Yüksek',bitrate:16,seconds:50.2},
                  {id:'maximum',label:'En yüksek',bitrate:24,seconds:51.4},
                ] as const).map(({id,label,bitrate,seconds})=>(
                  <label key={id} className={cn(
                    'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer',
                    videoQuality===id?'border-indigo-500/50 bg-indigo-500/20':'border-white/10 bg-white/5'
                  )}>
                    <input type="radio" name="karaoke-video-quality" value={id} checked={videoQuality===id}
                      onChange={()=>setVideoQuality(id)} disabled={rendering} className="accent-violet-400"/>
                    <span className="font-semibold text-zinc-100">{label}</span>
                    <span className="text-zinc-400">{bitrate} Mb/sn hedef</span>
                    <span className="ml-auto tabular-nums text-violet-200">{seconds.toLocaleString('tr-TR',{minimumFractionDigits:1})} sn</span>
                  </label>
                ))}
                <p className="text-[11px] leading-relaxed text-zinc-400">
                  Ölçüm: Lê Lê Dayê (6:09) · RTX 5060 · 1080p60 yatay
                </p>
                <label className="flex items-center gap-2 text-xs text-zinc-200">
                  <input type="checkbox" checked={prepareInBackground} className="accent-violet-400"
                    onChange={event=>setPrepareInBackground(event.target.checked)}/>
                  Arka planda hazırla
                </label>
                {prepareInBackground&&preparationStatus&&<p role="status" className="text-[11px] text-zinc-400">{preparationStatus}</p>}
              </fieldset>

              {/* Theme Color Picker */}
              <div className="p-4 rounded-2xl bg-[#14121c]/60 border border-white/10 space-y-3">
                <label className="text-xs font-bold text-zinc-200 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-indigo-400" />
                  <span>Renk teması</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'gold', name: 'Gold Studio', color: 'from-amber-500 to-amber-700' },
                    { id: 'neon', name: 'Neon Sky', color: 'from-cyan-200 to-sky-500' },
                    { id: 'cyberpunk', name: 'Cyberpunk', color: 'from-fuchsia-300 to-purple-600' },
                    { id: 'emerald', name: 'Emerald Wave', color: 'from-emerald-500 to-indigo-700' },
                  ].map((tItem) => (
                    <button
                      key={tItem.id}
                      onClick={() => setTheme(tItem.id as any)}
                      className={cn(
                        'p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5',
                        theme === tItem.id
                          ? 'bg-white/10 border-indigo-500/50 text-white shadow-md'
                          : 'bg-white/5 border-white/5 text-zinc-400 hover:text-white'
                      )}
                    >
                      <div className={cn('w-4 h-4 rounded-full bg-gradient-to-r shrink-0', tItem.color)} />
                      <span className="text-xs font-bold truncate">{tItem.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Video Header & Watermark Banner Customizer */}
            <div className="p-4 rounded-2xl bg-[#14121c]/60 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-200 flex items-center gap-2">
                  <Music className="w-4 h-4 text-indigo-400" />
                  <span>Video başlığı</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowHeader(!showHeader)}
                  className={cn(
                    "px-3 py-1 rounded-xl text-xs font-bold transition-all border",
                    showHeader
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                      : "bg-white/5 text-zinc-400 border-white/10"
                  )}
                >
                  {showHeader ? "✓ Başlık Açık" : "✕ Başlık Gizli"}
                </button>
              </div>

              {showHeader && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-3">
                    <div>
                      <span className="text-[10px] font-mono text-zinc-400 uppercase block mb-1 font-bold">1. Sanatçı Adı</span>
                      <input
                        type="text"
                        value={artist}
                        onChange={(e) => {setArtist(e.target.value);saveHeading(e.target.value,title);}}
                        className="w-full p-2.5 rounded-xl bg-[#262230] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-indigo-500"
                        placeholder="Sanatçı..."
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-mono text-zinc-400 uppercase block mb-1 font-bold">2. Şarkı Adı</span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => {setTitle(e.target.value);saveHeading(artist,e.target.value);}}
                        className="w-full p-2.5 rounded-xl bg-[#262230] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-indigo-500"
                        placeholder="Şarkı Adı..."
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-mono text-zinc-400 uppercase block mb-1 font-bold">3. Etiket</span>
                      <input
                        type="text"
                        value={headerPrefix}
                        onChange={(e) => {setHeaderPrefix(e.target.value);saveHeading(artist,title,e.target.value);}}
                        className="w-full p-2.5 rounded-xl bg-[#262230] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-indigo-500"
                        placeholder="Örn: Orjinal Karaoke"
                      />
                    </div>
                  </div>

                </div>
              )}
            <VideoCoverPicker key={vocalStem||instStem} value={coverImage} disabled={rendering} onBusyChange={setCoverLoading} onChange={image=>{
              setCoverImage(image);
              setVideoUrl(null);
              const key='uvr-video-cover:'+(vocalStem||instStem);
              if(image)projectStorage.setItem(key,image);else projectStorage.removeItem(key);
            }}/>
            </div>
            </div>
            </div>

          </div>
        )}

        {activeTab==='video'&&videoRenderError&&<div role="alert" className="border-t border-rose-400/20 bg-rose-400/10 px-6 py-3 text-sm text-rose-200">
          Video kaydedilemedi. {videoRenderError}
        </div>}
        {activeTab === 'video' && renderErrors.length > 0 && <div role="alert" className="border-t border-indigo-400/15 bg-indigo-400/5 px-6 py-3 text-sm text-indigo-200">Video oluşturmadan önce düzelt: {renderErrors[0]} <button className="ml-2 underline underline-offset-4" onClick={() => setActiveTab('lyrics')}>Senkrona dön</button></div>}
        {/* Modal Footer */}
        <div className="px-5 py-3 sm:px-8 shrink-0 border-t border-white/[0.06] bg-[#14121c]/60 flex items-center justify-between gap-3">
          <div className="text-xs text-zinc-400">
            <span className="font-semibold text-slate-200">{segments.length} satır</span>
            <button disabled={!history.current.past.length||isLiveSyncMode} onClick={()=>restoreEdit('undo')} className="ml-3 disabled:opacity-30">Geri al</button>
            <button disabled={!history.current.future.length||isLiveSyncMode} onClick={()=>restoreEdit('redo')} className="ml-3 disabled:opacity-30">İleri al</button>
            <button disabled={isSavingDb || loadingLyrics || saveConflict} onClick={() => {void saveCurrentProject(true).catch(() => {});}} className={cn('ml-3 hover:text-slate-200 disabled:opacity-60',saveError?'text-amber-200':'text-zinc-400')} title={lastSavedTime ? `Son kayıt: ${lastSavedTime}` : 'Sözleri ve proje ayarlarını diske kaydet'}>{isSavingDb ? 'Kaydediliyor…' : saveError || (lastSavedTime ? '✓ Kaydedildi' : 'Projeyi kaydet')}</button>
            {saveConflict&&<button disabled={isSavingDb||loadingLyrics} className="ml-3 text-amber-200 underline" onClick={()=>void reloadCurrentLyrics()}>Güncel kaydı yükle</button>}
            {(saveConflict||hasProtectedDraft)&&<button className="ml-3 text-amber-200 underline" onClick={downloadProtectedDraft}>Korunan taslağı indir</button>}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (audioRef.current) audioRef.current.pause();
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-bold transition-all"
            >
              Kapat
            </button>

            <button
              onClick={() => activeTab === 'verify' ? setActiveTab('lyrics') : activeTab === 'lyrics' ? setActiveTab('video') : void requestRender()}
              disabled={checkingHistory || rendering || coverLoading || loadingLyrics || segments.length === 0 || (activeTab === 'video' && renderErrors.length > 0)}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-400 hover:to-indigo-500 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-indigo-500/20 active:scale-95 transition-all disabled:opacity-50"
            >
              {rendering ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{renderStatusMsg || 'GPU · 1080p60 video işleniyor…'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{activeTab === 'verify' ? 'Senkronu kontrol et' : activeTab === 'lyrics' ? 'Video tasarımına geç' : checkingHistory?'Kontrol ediliyor…':exportsList.length?'Yeniden oluştur · 1080p60':'Videoyu oluştur · 1080p60'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {passageRow && <AudioPassageEditor key={`${vocalStem || instStem}:${passageRow.index}`} file={vocalStem || instStem} row={passageRow.index} segment={passageRow.original}
        onFit={updated=>fitPassageRow(segments, passageRow.index, updated, true).segment}
        onClose={()=>setPassageRow(null)} onApply={updated=>{
          const fitted=fitPassageRow(segments,passageRow.index,updated,true);
          const next=fitted.allSegments || segments.map((s,i)=>i===passageRow.index?fitted.segment:s);
          setSegments(next); triggerAutoSave(next,true); clearResolvedBindingProblem(passageRow.index,fitted.segment); setPassageRow(null);
          if(fitted.adjusted)onNotify('success','Sınır Çakışması Otomatik Çözüldü ✨',`${fitted.adjusted} kelimenin sınırı komşu satırlarla uyumlu hale getirildi.`);
          else onNotify('success','Ses Parçaları Kaydedildi','Satır sözleri ve süreleri başarıyla güncellendi.');
        }} />}
      {showReferenceModal && <LyricsReferenceModal key={vocalStem || instStem} sourceFile={vocalStem || instStem} duration={duration} segments={segments} onClose={() => setShowReferenceModal(false)} onApply={async (snapshot, edits) => {
        if (JSON.stringify(snapshot) !== JSON.stringify(segments)) throw new Error('Sözler değişti; pencereyi yeniden açıp karşılaştırın.');
        const requestId = ++lyricsRequestRef.current;
        stopStudioPlayback();
        setLoadingLyrics(true);
        stopWordPreview(); audioRef.current?.pause();
        try {
          flushPendingSave();
          await enqueueLyricsSave(() => Promise.resolve());
          // Saving normalizes word metadata/times, so the modal's visually identical
          // snapshot can be byte-wise stale by the time Apply is clicked. Start the
          // protected alignment from the authoritative just-saved DB snapshot.
          const latest=await api.getSavedLyrics(vocalStem || instStem);
          if(latest.revision!==lyricRevisionsRef.current[vocalStem||instStem])throw Error('Daha yeni bir kayıt var; güncel kaydı yükleyip yeniden karşılaştırın.');
          const latestSegments=latest.segments||[];
          if(latestSegments.length!==snapshot.length)throw new Error('Satır sayısı değişti; sözleri yeniden karşılaştırın.');
          const remappedEdits:Record<number,string>={};
          for(const [rawIndex,text] of Object.entries(edits)){
            const oldIndex=Number(rawIndex);
            const rowId=snapshot[oldIndex]?.id;
            const newIndex=rowId?latestSegments.findIndex(row=>row.id===rowId):oldIndex;
            if(newIndex<0||newIndex>=latestSegments.length)throw new Error('Seçilen satır değişti; sözleri yeniden karşılaştırın.');
            remappedEdits[newIndex]=text;
          }
          const result = await api.referenceRequest('apply', {file_name: vocalStem || instStem, segments: latestSegments, edits: remappedEdits, language: selectedLyricsLang, model_name: whisperModel});
          if (requestId !== lyricsRequestRef.current) return;
          if(result.revision!==undefined)lyricRevisionsRef.current[vocalStem||instStem]=result.revision;
          setSegments(result.segments);
          setLastSavedTime(new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}));
          onNotify('success', 'Sözler düzeltildi', 'Seçilen satırlar sesle hizalandı. Diğer satırların zamanları korundu.');
        } finally { if (requestId === lyricsRequestRef.current) setLoadingLyrics(false); }
      }}/>}
      {/* Paste Lyrics & Auto-Align Modal */}
      {showPasteModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#14121c]/80 backdrop-blur-md animate-in fade-in">
          <div role="dialog" aria-modal="true" aria-label="Söz ara, yapıştır ve senkronla" className="bg-[#262230] border border-indigo-500/30 rounded-3xl max-w-2xl max-h-[90vh] overflow-y-auto w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ClipboardPaste className="w-5 h-5 text-indigo-400" />
                <h3 className="text-base font-bold font-outfit text-white">Söz Ara, Yapıştır & Senkronla</h3>
              </div>
              <button
                onClick={() => setShowPasteModal(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
            Sözlerinizi aşağıya yazın veya yapıştırın. Metin yalnızca satır satır eklenir. Sonrasında “Otomatik senkronla ve bağla” düğmesine basabilir ya da zamanlarını elle ayarlayabilirsiniz.
            </p>

            <LyricsCatalogSearch initialTitle={title} initialArtist={artist} onSelect={setPastedLyricsText} onBusyChange={setCatalogBusy} disabled={isAligningPasted}/>
            <label htmlFor="pasted-song-lyrics" className="block text-xs font-semibold text-zinc-300">Sözler · seçilen metni düzenleyin veya elle yapıştırın</label>

            <textarea
              id="pasted-song-lyrics"
              disabled={isAligningPasted||catalogBusy}
              value={pastedLyricsText}
              onChange={(e) => updateLyricInput(e.currentTarget, setPastedLyricsText)}
              placeholder={"Örnek:\nBir fırtına tuttu bizi deryaya kardı\nO bizim kavuşmalarımız a mahşere kaldı\n..."}
              rows={8}
              className="w-full bg-[#14121c]/90 border border-white/10 focus:border-indigo-500 rounded-2xl p-3.5 text-xs text-slate-200 outline-none resize-none font-mono leading-relaxed placeholder:text-slate-600"
            />

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-200 text-xs font-bold transition-all cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={!pastedLyricsText.trim() || isAligningPasted || catalogBusy}
                onClick={() => {
                    const rows: LyricSegment[] = pastedLyricsText.split(/\r?\n/).map(text=>text.trim()).filter(Boolean).map(text=>({
                      id:crypto.randomUUID(), text, start:0, end:0,
                      words:text.split(/\s+/).map(word=>({word,start:0,end:0,timing_source:'estimated' as const,needs_review:true})),
                    }));
                    setSegments(rows);
                    setShowPasteModal(false);
                    setPastedLyricsText('');
                    onNotify('success','Sözler eklendi',`${rows.length} satır eklendi. Hazır olduğunuzda “Otomatik senkronla ve bağla” düğmesine basabilirsiniz.`);
                }}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-600 hover:from-indigo-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-indigo-600/30 cursor-pointer disabled:opacity-50"
              >
                {isAligningPasted ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{lyricsProgress}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Sözleri Satır Satır Ekle</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {showClearLyrics && <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="clear-lyrics-title">
        <div className="w-full max-w-md rounded-2xl border border-rose-400/25 bg-[#211c2b] p-6 shadow-2xl">
          <h3 id="clear-lyrics-title" className="text-lg font-bold text-white">Bu şarkının tüm söz satırları silinsin mi?</h3>
          <p className="mt-3 text-sm text-zinc-300">Kilitli satırlar, SOLO etiketleri ve kelime bağlantıları dahil tüm söz satırları temizlenir. Diğer şarkılar ve ses dosyaları korunur.</p>
          <div className="mt-5 flex justify-end gap-3">
            <button disabled={clearingLyrics} onClick={()=>setShowClearLyrics(false)} className="rounded-xl bg-white/10 px-4 py-2 text-sm text-white disabled:opacity-50">Vazgeç</button>
            <button disabled={clearingLyrics} onClick={()=>void clearSongLyrics()} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-50">{clearingLyrics?'Siliniyor…':'Tüm satırları sil'}</button>
          </div>
        </div>
      </div>}
    </div>
    </>,
    document.body
  );
};
