'use client';

import {stopStudioPlayback,useStudioPlaybackStop} from '@/lib/studio-playback';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import WaveSurfer from 'wavesurfer.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Download,
  Sliders,
  RotateCcw,
  Sparkles,
  Music,
  Mic,
  Loader2,
  ArrowRightLeft,
  Droplets,
  Scissors,
  Clapperboard,
} from 'lucide-react';
import { Language, AccentColor } from '@/lib/types';
import { cn, formatTime, chromaticNotes } from '@/lib/utils';
import { getTranslation } from '@/lib/translations';
import { api } from '@/lib/api';
import { runAudioJob } from '@/lib/audio-jobs';
import { NOTE_NAMES, transposeKey } from '@/lib/musical-key';
import { projectStorage } from '@/lib/project-storage';
import {matchedInstrumental,transferStemSelection,waveformRange,type StemPair,type TransferRange} from '@/lib/stem-transfer';
import { StudioSelect } from './StudioSelect';
import { LyricsModal } from './LyricsModal';
import { VisualizerExportModal } from './VisualizerExportModal';
import { KaraokeStudioModal } from './KaraokeStudioModal';
import { RestoreModal } from './RestoreModal';
import { ABCompareModal } from './ABCompareModal';

interface StemAudioPlayerProps {
  stem: string;
  allStems?: string[];
  lang: Language;
  accentColor: AccentColor;
  onNewStemCreated?: (filename: string) => void;
  onTransferRequested?: (time:number,range?:TransferRange) => void;
  onTransferApplied?: (before:StemPair,after:StemPair,time:number) => void;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, message?: string) => void;
}

export const StemAudioPlayer: React.FC<StemAudioPlayerProps> = ({
  stem,
  allStems,
  lang,
  accentColor,
  onNewStemCreated,
  onTransferRequested,
  onTransferApplied,
  onNotify,
}) => {
  const t = (key: string) => getTranslation(lang, key);
  const stemAccent = {indigo:'183 161 245',emerald:'129 200 178',rose:'233 154 180',amber:'251 191 36',violet:'202 159 233'}[accentColor];
  const toolButton = 'px-3 py-2 rounded-xl bg-white/[0.035] hover:bg-preset/10 text-slate-300 hover:text-preset border border-white/10 hover:border-preset/30 text-sm font-semibold transition-colors flex items-center gap-1.5 active:scale-95 disabled:opacity-50';
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [selection,setSelection]=useState<TransferRange|null>(null);
  const [draftRange,setDraftRange]=useState<TransferRange|null>(null);
  const drag=useRef<{id:number;x:number;time:number;moved:boolean}|null>(null);
  const suppressClick=useRef(false);
  const transferInFlight=useRef(false);
  const [transferring,setTransferring]=useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [showKaraokeModal, setShowKaraokeModal] = useState(false);
  useEffect(() => {
    try {
      const saved=sessionStorage.getItem('uvr-restart-player:'+stem);
      if(saved){setShowKaraokeModal(!!JSON.parse(saved).karaoke);}
    } catch {}
  },[stem]);
  useEffect(() => {
    const capture=()=>sessionStorage.setItem('uvr-restart-player:'+stem,JSON.stringify({karaoke:showKaraokeModal,time:wsRef.current?.getCurrentTime() || 0}));
    window.addEventListener('uvr-before-restart',capture);
    return()=>window.removeEventListener('uvr-before-restart',capture);
  },[stem,showKaraokeModal]);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [showABCompareModal, setShowABCompareModal] = useState(false);

  const isRestoredStem = stem.startsWith('Restored_') || stem.startsWith('Denoised_');
  const counterpartStem = (() => {
    if (!allStems || allStems.length <= 1) return null;
    if (isRestoredStem) {
      const rawTarget = stem.replace(/^Restored_|^Denoised_/, '').replace(/_\d+\.flac$/, '').toLowerCase();
      return allStems.find((s) => s !== stem && s.toLowerCase().includes(rawTarget)) ||
             allStems.find((s) => !s.startsWith('Restored_') && !s.startsWith('Denoised_')) || null;
    } else {
      const baseStem = stem.replace(/\.[^/.]+$/, '').toLowerCase();
      return allStems.find((s) => (s.startsWith('Restored_') || s.startsWith('Denoised_')) && s.toLowerCase().includes(baseStem)) ||
             allStems.find((s) => s.startsWith('Restored_') || s.startsWith('Denoised_')) || null;
    }
  })();

  // Pitch & Tempo State
  const [showPitchTempo, setShowPitchTempo] = useState(false);
  const settingsKey='uvr-stem-settings:'+stem;
  const readSettings=()=>{try{return JSON.parse(projectStorage.getItem(settingsKey)||'{}');}catch{return {};}};
  const [sourceKeyOverride,setSourceKeyOverride]=useState<string>(()=>readSettings().sourceKey||'');
  const [pitchShift, setPitchShift] = useState<number>(()=>readSettings().pitch??0);
  const [tempoFactor, setTempoFactor] = useState<number>(()=>readSettings().tempo??1.0);
  const [isModifying, setIsModifying] = useState(false);

  const [preparingPitch,setPreparingPitch]=useState(false);
  const [pitchProgress,setPitchProgress]=useState('');
  const previewOwner=useRef('');
  if(!previewOwner.current)previewOwner.current=globalThis.crypto.randomUUID();
  const [pitchError,setPitchError]=useState('');
  const [previewRetry,setPreviewRetry]=useState(0);
  const appliedPitchRef=useRef(0);
  const playbackSettings=useRef({pitch:0,tempo:1,volume:1,muted:false});
  playbackSettings.current={pitch:pitchShift,tempo:tempoFactor,volume,muted:isMuted};
  const resumePreviewRef=useRef(false);
  useStudioPlaybackStop(() => {
    resumePreviewRef.current = false;
    wsRef.current?.pause();
  });
  const previewBusyRef=useRef(false);
  const previewPositionRef=useRef(0);

  const updateLivePlayback = useCallback((_pitch:number,tempo:number) => {
    // Pitch is baked into a duration-preserving preview. Native tempo preserves it.
    wsRef.current?.setPlaybackRate(tempo,true);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const colorMap: Record<AccentColor, { progress: string; cursor: string }> = {
      indigo: { progress: '#9275d6', cursor: '#d0c3ff' },
      emerald: { progress: '#45a98c', cursor: '#ade0cf' },
      rose: { progress: '#d7658c', cursor: '#f3bbcc' },
      amber: { progress: '#f59e0b', cursor: '#fbbf24' },
      violet: { progress: '#ac74d1', cursor: '#ddc2f4' },
    };
    const themeColors = colorMap[accentColor] || colorMap.indigo;

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#62566f',
      progressColor: themeColors.progress,
      cursorColor: themeColors.cursor,
      barWidth: 2.5,
      barGap: 2,
      barRadius: 3,
      height: 56,
      url: `/output/${encodeURIComponent(stem)}`,
    });

    ws.on('ready', () => {
      setDuration(ws.getDuration());
      try {
        const saved=sessionStorage.getItem('uvr-restart-player:'+stem);
        if(saved){ws.setTime(Math.min(JSON.parse(saved).time || 0,ws.getDuration()));sessionStorage.removeItem('uvr-restart-player:'+stem);}
      } catch {}
      updateLivePlayback(0, playbackSettings.current.tempo);
    });

    ws.on('play', () => setIsPlaying(true));
    ws.on('pause', () => setIsPlaying(false));

    ws.on('timeupdate',setCurrentTime);

    ws.on('finish', () => {
      setIsPlaying(false);
    });

    ws.on('error', (e) => {
      console.warn('WaveSurfer error:', e);
    });

    wsRef.current = ws;
    appliedPitchRef.current=0;

    return () => {
      try {
        wsRef.current=null;
        ws.destroy();
      } catch (err) {}
    };
  }, [stem, accentColor]);

  // Changing tone rebuilds only the preview, never the user's source file.
  useEffect(()=>{
    const ws=wsRef.current;if(!ws)return;
    const controller=new AbortController();
    if(!previewBusyRef.current){
      previewPositionRef.current=ws.getCurrentTime();
      resumePreviewRef.current=ws.isPlaying();
    }
    const needsPreview=pitchShift!==appliedPitchRef.current;
    if(!needsPreview&&!previewBusyRef.current){setPitchError('');return;}
    previewBusyRef.current=true;setPreparingPitch(true);setPitchError('');ws.pause();
    const timer=setTimeout(async()=>{
      try{
        if(pitchShift===0){
          await ws.load(`/output/${encodeURIComponent(stem)}`);
        }else{
          const job=await runAudioJob({file_name:stem,pitch_semitones:pitchShift,kind:'preview',owner:previewOwner.current},controller.signal,j=>setPitchProgress(j.message));
          const response=await fetch(`/api/audio/jobs/${job.id}/result`,{signal:controller.signal});
          if(!response.ok)throw Error('Önizleme dosyası alınamadı. Tekrar dene.');
          const blob=await response.blob();if(controller.signal.aborted)return;
          await ws.loadBlob(blob);
        }
        if(controller.signal.aborted||wsRef.current!==ws)return;
        appliedPitchRef.current=pitchShift;
        ws.setPlaybackRate(playbackSettings.current.tempo,true);
        ws.setTime(Math.min(previewPositionRef.current,ws.getDuration()));
        setCurrentTime(ws.getCurrentTime());
        ws.setVolume(playbackSettings.current.volume);ws.setMuted(playbackSettings.current.muted);
        previewBusyRef.current=false;setPreparingPitch(false);
        if(resumePreviewRef.current)await ws.play();
      }catch(error){
        if(!controller.signal.aborted){previewBusyRef.current=false;setPreparingPitch(false);setPitchError((error as Error).message);}
      }
    },350);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[pitchShift,stem,accentColor,previewRetry]);

  useEffect(() => {
    updateLivePlayback(pitchShift, tempoFactor);
  }, [pitchShift, tempoFactor, updateLivePlayback]);

  const handleTogglePlay = () => {
    if (!wsRef.current || previewBusyRef.current || pitchError) return;
    wsRef.current.playPause();
  };

  const handleToggleMute = () => {
    if (!wsRef.current) return;
    const newMuted = !isMuted;
    wsRef.current.setMuted(newMuted);
    setIsMuted(newMuted);
  };

  const handleVolumeChange = (val: number) => {
    if (!wsRef.current) return;
    setVolume(val);
    wsRef.current.setVolume(val);
    if (val > 0 && isMuted) {
      wsRef.current.setMuted(false);
      setIsMuted(false);
    }
  };

  const handlePitchChange = (newPitch: number) => {
    setPitchShift(newPitch);
    updateLivePlayback(newPitch, tempoFactor);
  };

  const handleTempoChange = (newTempo: number) => {
    setTempoFactor(newTempo);
    updateLivePlayback(pitchShift, newTempo);
  };

  const handleResetPitchTempo = () => {
    setPitchShift(0);
    setTempoFactor(1.0);
    updateLivePlayback(0, 1.0);
  };

  const handleExportStem = async () => {
    setIsModifying(true);
    try {
      const job=await runAudioJob({file_name:stem,pitch_semitones:pitchShift,tempo_factor:tempoFactor,kind:'export'});
      const res={status:'success',filename:job.output_file!,message:''};

      if (res.status === 'success') {
        onNotify('success', t('Process & Export New Stem'), res.filename);
        if (onNewStemCreated) onNewStemCreated(res.filename);
        setShowPitchTempo(false);
        handleResetPitchTempo();
      } else {
        onNotify('error', 'Export Failed', res.message || 'Error modifying audio');
      }
    } catch (e: any) {
      onNotify('error', 'Export Failed', e.message);
    } finally {
      setIsModifying(false);
    }
  };

  const isVocal = stem.toLowerCase().includes('vocal') || stem.toLowerCase().includes('vox');
  const canSelect=Boolean(isVocal&&onTransferRequested&&duration>0&&!preparingPitch&&!pitchError&&!transferring);
  const transferTarget=matchedInstrumental(stem,allStems??[]);
  const marked=draftRange??selection;
  const atPointer=(e:React.PointerEvent<HTMLDivElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect();
    return Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))*duration;
  };
  const openTransfer=()=>{
    wsRef.current?.pause();
    onTransferRequested?.(selection?.start??wsRef.current?.getCurrentTime()??0,selection??undefined);
  };
  const listenToSelection=()=>{
    const player=wsRef.current;
    if(!player||!selection)return;
    stopStudioPlayback();
    void player.play(selection.start,selection.end).catch(()=>onNotify('error',lang==='tr'?'Seçim oynatılamadı':'Could not play selection'));
  };
  const quickTransfer=async()=>{
    if(!selection||!transferTarget||!onTransferApplied||transferInFlight.current)return;
    const pair={vocal:stem,instrumental:transferTarget};
    transferInFlight.current=true;setTransferring(true);
    stopStudioPlayback();
    try{
      const result=await transferStemSelection(pair,selection,{amount:1,scope:'selected'});
      onTransferApplied(pair,{vocal:result.vocal,instrumental:result.instrumental},result.start);
      onNotify('success',lang==='tr'?'Seçim enstrümana aktarıldı':'Selection transferred');
    }catch(error){
      onNotify('error',lang==='tr'?'Aktarım başarısız':'Transfer failed',(error as Error).message);
    }finally{
      transferInFlight.current=false;setTransferring(false);
    }
  };
  const isInst = stem.toLowerCase().includes('instrumental') || stem.toLowerCase().includes('inst') || stem.toLowerCase().includes('other');

  // New Feature States
  const [analysis, setAnalysis] = useState<{ bpm: number; key: string; camelot: string } | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isQuickCleaning, setIsQuickCleaning] = useState(false);
  const [showLyricsModal, setShowLyricsModal] = useState(false);
  const [showVisualizerModal, setShowVisualizerModal] = useState(false);

  const sourceKey=sourceKeyOverride||analysis?.key||'';
  const noteLabel=(shift:number)=>transposeKey(sourceKey,shift,lang)||`${shift>0?'+':''}${shift} yarım ton`;
  useEffect(()=>{projectStorage.setItem(settingsKey,JSON.stringify({pitch:pitchShift,tempo:tempoFactor,sourceKey:sourceKeyOverride}));},[settingsKey,pitchShift,tempoFactor,sourceKeyOverride]);
  // Auto-analyze audio key and BPM on mount
  useEffect(() => {
    let isMounted = true;
    const fetchAnalysis = async () => {
      setIsAnalyzing(true);
      try {
        const data = await api.analyzeAudio(stem);
        if (isMounted && data.key) {
          setAnalysis({
            bpm: data.bpm,
            key: data.key,
            camelot: data.camelot,
          });
        }
      } catch (e) {
        // silent fail
      } finally {
        if (isMounted) setIsAnalyzing(false);
      }
    };
    fetchAnalysis();
    return () => {
      isMounted = false;
    };
  }, [stem]);

  const [cleanProgress, setCleanProgress] = useState<number | null>(null);

  const handleQuickClean = async (cleanType: 'dereverb' | 'debleed') => {
    setIsQuickCleaning(true);
    setCleanProgress(10);
    try {
      const res = await api.quickClean({
        file_name: stem,
        clean_type: cleanType,
      });
      if (res.task_id) {
        onNotify(
          'info',
          cleanType === 'dereverb' ? '💧 De-Reverb Başlatıldı' : '✂️ De-Bleed Başlatıldı',
          'Arka planda 2. aşama stüdyo temizliği yapılıyor...'
        );

        const pollInterval = setInterval(async () => {
          try {
            const statusRes = await api.getTaskStatus(res.task_id);
            const p = Math.round((statusRes.progress || 0.1) * 100);
            setCleanProgress(Math.max(10, Math.min(99, p)));

            if (statusRes.status === 'completed') {
              clearInterval(pollInterval);
              setIsQuickCleaning(false);
              setCleanProgress(null);

              const newStems = statusRes.stems || statusRes.results || [];
              const cleanedFile = newStems[0] || '';

              onNotify(
                'success',
                cleanType === 'dereverb' ? '💧 De-Reverb Tamamlandı!' : '✂️ De-Bleed Tamamlandı!',
                cleanedFile ? `Temizlenen ses: ${cleanedFile}` : 'İkinci aşama stüdyo temizliği başarıyla bitti.'
              );

              if (cleanedFile && onNewStemCreated) {
                onNewStemCreated(cleanedFile);
              }
            } else if (statusRes.status === 'failed') {
              clearInterval(pollInterval);
              setIsQuickCleaning(false);
              setCleanProgress(null);
              onNotify('error', 'Temizlik Başarısız', statusRes.error || statusRes.message || 'Hata oluştu');
            }
          } catch (err) {
            // silent polling retry
          }
        }, 1200);
      }
    } catch (e: any) {
      setIsQuickCleaning(false);
      setCleanProgress(null);
      onNotify('error', 'Temizlik Başarısız', e.message);
    }
  };

  return (
    <div
      style={{'--preset-accent':stemAccent} as React.CSSProperties}
      className="stem-player border border-white/10 rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-preset/5 via-[#211d2b] to-[#191621] shadow-xl shadow-black/10 space-y-4 relative overflow-hidden"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="rounded-xl bg-preset/10 p-3 text-preset">{isVocal ? <Mic size={20} /> : <Music size={20} />}</div>
          <div className="min-w-0">
            <h4 className="text-lg font-bold text-white">{isVocal ? (lang === 'tr' ? 'Vokal' : 'Vocals') : isInst ? (lang === 'tr' ? 'Enstrüman' : 'Instrumental') : (lang === 'tr' ? 'Ayrılmış kanal' : 'Separated track')}</h4>
            <p className="mt-1 truncate text-sm text-slate-400" title={stem}>{stem}</p>
            {analysis && <p className="mt-2 text-sm font-mono text-slate-300">{analysis.key} ({analysis.camelot}) · {analysis.bpm} BPM</p>}
          </div>
        </div>
        <a href={`/output/${encodeURIComponent(stem)}`} download={stem}
          className="flex shrink-0 items-center gap-2 rounded-xl border border-preset/30 bg-preset/10 px-3 py-2.5 text-sm font-semibold text-preset hover:bg-preset/20"
          aria-label={lang === 'tr' ? 'Kanalı dışa aktar' : 'Export track'}>
          <Download size={16} /><span className="hidden sm:inline">{lang === 'tr' ? 'Dışa aktar' : 'Export'}</span>
        </a>
      </div>

      {/* Waveform Player */}
      <div className="track-playback">
        {preparingPitch&&<p role="status" className="flex items-center gap-2 text-xs text-preset"><Loader2 size={14} className="animate-spin"/>{pitchProgress||'Ton hazırlanıyor · Tempo korunuyor…'}</p>}
        {pitchError&&<div role="alert" className="text-xs text-rose-300">{pitchError} <button className="underline" onClick={()=>setPreviewRetry(value=>value+1)}>Tekrar dene</button></div>}
        <div className={cn('relative w-full',canSelect?'cursor-crosshair select-none':'cursor-pointer')}
          onPointerDown={e=>{
            suppressClick.current=false;
            if(!canSelect||e.button!==0||e.pointerType==='touch')return;
            drag.current={id:e.pointerId,x:e.clientX,time:atPointer(e),moved:false};
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e=>{
            const gesture=drag.current;
            if(!gesture||gesture.id!==e.pointerId)return;
            if(!gesture.moved&&Math.abs(e.clientX-gesture.x)<4)return;
            if(!gesture.moved)wsRef.current?.pause();
            gesture.moved=true;
            setDraftRange(waveformRange(gesture.time,atPointer(e),duration));
          }}
          onPointerUp={e=>{
            const gesture=drag.current;
            if(!gesture||gesture.id!==e.pointerId)return;
            drag.current=null;
            suppressClick.current=true;
            setDraftRange(null);
            const end=atPointer(e);
            if(!gesture.moved){wsRef.current?.setTime(end);return;}
            const range=waveformRange(gesture.time,end,duration);
            if(range){setSelection(range);wsRef.current?.setTime(range.start);}
          }}
          onLostPointerCapture={()=>{drag.current=null;setDraftRange(null);}}
          onClickCapture={e=>{
            if(suppressClick.current){suppressClick.current=false;e.stopPropagation();}
          }}>
          <div ref={containerRef} className="w-full" />
          {marked&&duration>0&&<div aria-hidden="true" className="pointer-events-none absolute inset-y-0 rounded-sm border-x-2 border-preset bg-preset/20"
            style={{left:`${marked.start/duration*100}%`,width:`${(marked.end-marked.start)/duration*100}%`}} />}
        </div>
        {isVocal&&onTransferRequested&&duration>0&&(selection?
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
            <span aria-live="polite" className="text-xs font-mono text-preset">{selection.start.toFixed(2)}–{selection.end.toFixed(2)} {lang==='tr'?'sn':'s'}</span>
            <button type="button" className={toolButton} disabled={!canSelect} onClick={listenToSelection}><Play size={14}/>{lang==='tr'?'Seçimi dinle':'Play selection'}</button>
            {transferTarget&&onTransferApplied?
              <button type="button" className={cn(toolButton,'border-preset/30 bg-preset/10 text-preset')} disabled={!canSelect} onClick={()=>void quickTransfer()}>
                {transferring?<Loader2 size={14} className="animate-spin"/>:<ArrowRightLeft size={14}/>}
                {lang==='tr'?'Enstrümana aktar · %100':'Transfer to instrumental · 100%'}
              </button>:
              <button type="button" className={toolButton} disabled={!canSelect} onClick={openTransfer}>{lang==='tr'?'Enstrüman kanalını seç':'Choose instrumental track'}</button>}
            <button type="button" className="px-2 py-1 text-xs text-slate-300 hover:text-white disabled:opacity-50" disabled={transferring}
              onClick={()=>{wsRef.current?.pause();setSelection(null);}}>{lang==='tr'?'Seçimi temizle':'Clear selection'}</button>
          </div>:
          <p className="text-xs text-slate-400">{lang==='tr'?'Aralık seçmek için vokal dalgası üzerinde sürükle.':'Drag across the vocal waveform to select a range.'}</p>)}

        {/* Player Controls */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-3">
            {/* Play/Pause Button */}
            <button
              onClick={handleTogglePlay}
              aria-label={isPlaying ? (lang === 'tr' ? 'Duraklat' : 'Pause') : (lang === 'tr' ? 'Dinle' : 'Play')}
              disabled={preparingPitch||!!pitchError}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-preset text-slate-950 hover:brightness-110 disabled:opacity-40"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
            </button>

            {/* Time Indicator */}
            <div className="text-sm font-mono text-slate-300">
              <span className="text-white font-bold">{formatTime(currentTime)}</span> /{' '}
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Volume Control */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleToggleMute}
              aria-label={isMuted ? (lang === 'tr' ? 'Sesi aç' : 'Unmute') : (lang === 'tr' ? 'Sesi kapat' : 'Mute')}
              className="rounded-lg p-2 text-slate-300 hover:text-white transition-colors"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              aria-label={lang === 'tr' ? 'Ses seviyesi' : 'Volume'}
              value={isMuted ? 0 : volume}
              onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
              className="w-16 sm:w-20 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
        {isVocal&&onTransferRequested&&<button className={toolButton} disabled={transferring} onClick={openTransfer}><ArrowRightLeft size={15}/>{selection?(lang==='tr'?'Aktarım ince ayarı':'Advanced transfer'):(lang==='tr'?'Seç ve enstrümana aktar':'Select and transfer')}</button>}
        {/* 1080p YouTube Karaoke Video Generator */}
        <button
          onClick={() => setShowKaraokeModal(true)}
          className={toolButton}
          title="Şarkı sözlerini düzenleyip 1080p YouTube Karaoke Videosu (MP4) Oluştur"
        >
          <Mic className="w-3.5 h-3.5 text-preset" />
          <span>Karaoke Video</span>
        </button>

        {/* Instant A/B Quality Comparison Button (Available when paired stem exists) */}
        {counterpartStem && (
          <button
            onClick={() => setShowABCompareModal(true)}
            className="px-3 py-2 rounded-xl border border-preset/30 bg-preset/10 text-preset text-sm font-semibold flex items-center gap-2 hover:bg-preset/20"
            title="Orijinal ve Onarılmış ses arasındaki kalite farkını canlı senkronize dinleyin ve spektrumu inceleyin"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-preset" />
            <span>A/B Karşılaştır</span>
          </button>
        )}

        {/* Pitch & Tempo Toggle */}
        <button
          onClick={() => setShowPitchTempo(!showPitchTempo)}
          aria-expanded={showPitchTempo}
          className={cn(
            'px-3 py-2 rounded-xl border text-sm font-bold transition-all flex items-center gap-1.5 active:scale-95',
            showPitchTempo || pitchShift !== 0 || tempoFactor !== 1.0
              ? 'bg-preset/15 border-preset/30 text-preset'
              : 'bg-white/[0.035] border-white/10 text-slate-300 hover:bg-preset/10 hover:text-preset'
          )}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>{t('Pitch & Tempo Editor')}</span>
        </button>
        <details className="basis-full group">
          <summary className="mt-2 w-fit cursor-pointer rounded-xl px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white">{lang === 'tr' ? 'Diğer işlemler' : 'More tools'}</summary>
          <div className="mt-3 flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-black/10 p-3">
        {/* Quick 2-Pass Clean Button */}
        {isVocal && (
          <button
            onClick={() => handleQuickClean('dereverb')}
            disabled={isQuickCleaning}
            className={toolButton}
            title="Vokal arkasındaki tüm oda yankısını siler"
          >
            {isQuickCleaning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Droplets className="w-3.5 h-3.5 text-preset" />}
            <span>{isQuickCleaning ? `Temizleniyor %${cleanProgress || 10}` : 'Yankıyı Sil'}</span>
          </button>
        )}

        {isInst && (
          <button
            onClick={() => handleQuickClean('debleed')}
            disabled={isQuickCleaning}
            className={toolButton}
            title="Enstrümantaldeki tüm artık vokal fısıltılarını kazır"
          >
            {isQuickCleaning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5 text-preset" />}
            <span>{isQuickCleaning ? `Kazınıyor %${cleanProgress || 10}` : 'Kalıntıyı Kazı'}</span>
          </button>
        )}

        {/* AI Karaoke Lyrics Button */}
        {isVocal && (
          <button
            onClick={() => setShowLyricsModal(true)}
            className={toolButton}
            title="Şarkı Sözlerini (.LRC/.SRT) Çıkar & Oynat"
          >
            <Mic className="w-3.5 h-3.5 text-preset" />
            <span>Sözler</span>
          </button>
        )}

        {/* 1080p Video Visualizer Export */}
        <button
          onClick={() => setShowVisualizerModal(true)}
          className={toolButton}
          title="1080p Dalga Formlu Video (TikTok/Reels/YouTube) Oluştur"
        >
          <Clapperboard className="w-3.5 h-3.5 text-preset" />
          <span>Video Klip</span>
        </button>

        {/* AI Restoration & Super-Resolution (AudioSR + Roformer Denoise) */}
        <button
          onClick={() => setShowRestoreModal(true)}
          className={toolButton}
          title="AudioSR + Roformer Denoise ile 48kHz Stüdyo Master Restorasyonu"
        >
          <Sparkles className="w-3.5 h-3.5 text-preset" />
          <span>AI Onar & Parlat</span>
        </button>

          </div>
        </details>
      </div>

      {/* Pitch & Tempo Interactive Panel */}
      {showPitchTempo && (
        <div className="p-6 rounded-2xl bg-gradient-to-br from-violet-500/10 to-fuchsia-500/10 border border-violet-500/20 space-y-6">
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-200">
            <span>Kaynak ton</span><StudioSelect value={sourceKeyOverride} onValueChange={setSourceKeyOverride} aria-label="Kaynak tonunu düzelt">
              <option value="">Analiz: {analysis?.key||'Henüz bilinmiyor'}</option>
              {NOTE_NAMES.flatMap(n=>['major','minor'].map(mode=><option key={n+mode} value={`${n} ${mode}`}>{transposeKey(`${n} ${mode}`,0,lang)}</option>))}
            </StudioSelect><span>→ {noteLabel(pitchShift)}</span>
          </div>
          <p className="text-xs text-slate-300">Ton ve tempo bağımsızdır. Ton değiştirmek hızı değiştirmez; tempo ayarı seçilen tonu korur. Yüksek kaliteli ton önizlemesi, şarkının uzunluğuna göre biraz zaman alabilir.</p>
          {/* Header & Reset Button */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-400" />
              <h5 className="text-sm font-bold text-white font-outfit">
                {t('Pitch & Tempo Editor')}
              </h5>
            </div>
            {(pitchShift !== 0 || tempoFactor !== 1.0) && (
              <button
                onClick={handleResetPitchTempo}
                className="text-xs text-violet-300 hover:text-white px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 transition-all font-mono font-medium flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('Reset')}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Pitch / Musical Note Slider */}
            <div className="space-y-3">
              <div className="flex justify-between items-end">
                <label className="text-xs font-bold text-violet-400 uppercase tracking-widest">
                  {t('Pitch (Semitones)')}
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-xl font-mono font-bold text-white">
                    {pitchShift > 0 ? `+${pitchShift}` : pitchShift}
                  </span>
                  <span className="text-xs font-mono font-bold text-violet-300 px-2 py-0.5 rounded bg-violet-500/20 border border-violet-500/30">
                    {noteLabel(pitchShift)}
                  </span>
                </div>
              </div>

              <input
                type="range"
                min="-12"
                max="12"
                step="1"
                value={pitchShift}
                onChange={(e) => handlePitchChange(parseInt(e.target.value, 10))}
                className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-violet-500"
              />

              <div className="flex justify-between text-xs text-slate-500 font-bold uppercase">
                <span>-12 (−1 oktav)</span>
                <span>0 (Orijinal)</span>
                <span>+12 (+1 oktav)</span>
              </div>

              {/* 12-TET Chromatic Note Buttons */}
              <div className="pt-2">
                <div className="text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <span>🎵</span>
                    <span>{t('Quick Note Selection')}</span>
                  </span>
                  <span className="text-xs text-violet-400 font-mono">12-TET Scale</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {chromaticNotes.map((n) => {
                    const isSelected = pitchShift === n.semitones;
                    return (
                      <button
                        key={n.semitones}
                        type="button"
                        onClick={() => handlePitchChange(n.semitones)}
                        className={cn(
                          'px-2 py-0.5 text-xs rounded border transition-all active:scale-95 font-mono',
                          isSelected
                            ? 'bg-violet-600 text-white font-bold border-violet-400 shadow-md shadow-violet-500/40 ring-1 ring-violet-400'
                            : 'bg-slate-900/80 hover:bg-slate-800 text-slate-300 border-slate-700/60 hover:text-white'
                        )}
                      >
                        {noteLabel(n.semitones)} ({n.semitones>0?'+':''}{n.semitones})
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Tempo (Speed) Controls */}
            <div className="space-y-3">
              <div className="flex justify-between items-end">
                <label className="text-xs font-bold text-fuchsia-400 uppercase tracking-widest">
                  {t('Tempo (Speed)')}
                </label>
                <span className="text-xl font-mono font-bold text-white">{tempoFactor}x</span>
              </div>

              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.05"
                value={tempoFactor}
                onChange={(e) => handleTempoChange(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
              />

              <div className="flex justify-between text-xs text-slate-500 font-bold uppercase">
                <span>0.5x</span>
                <span>1.0x</span>
                <span>2.0x</span>
              </div>

              {/* Quick Tempo Buttons */}
              <div className="pt-2">
                <div className="text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <span>⚡</span>
                    <span>BPM / Speed</span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {[0.75, 0.9, 1.0, 1.1, 1.25, 1.5, 2.0].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => handleTempoChange(spd)}
                      className={cn(
                        'px-2 py-0.5 text-xs rounded border transition-all active:scale-95 font-mono',
                        tempoFactor === spd
                          ? 'bg-indigo-600 text-white font-bold border-indigo-400 shadow-md shadow-indigo-500/40 ring-1 ring-indigo-400'
                          : 'bg-slate-900/80 hover:bg-slate-800 text-slate-300 border-slate-700/60 hover:text-white'
                      )}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Process & Export Button */}
          <button
            onClick={handleExportStem}
            disabled={isModifying}
            className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-xl shadow-violet-500/20 active:scale-95 disabled:opacity-50"
          >
            {isModifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('Processing Audio...')}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>{t('Process & Export New Stem')}</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Synchronized Live Lyrics Modal */}
      <LyricsModal
        isOpen={showLyricsModal}
        onClose={() => setShowLyricsModal(false)}
        fileName={stem}
        currentTime={currentTime}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onSeek={(time) => {
          if (wsRef.current) {
            const dur = wsRef.current.getDuration();
            if (dur > 0) {
              wsRef.current.seekTo(time / dur);
            }
          }
        }}
        lang={lang}
        onNotify={onNotify}
      />

      {/* 1080p Video Visualizer Export Modal */}
      <VisualizerExportModal
        isOpen={showVisualizerModal}
        onClose={() => setShowVisualizerModal(false)}
        fileName={stem}
        lang={lang}
        onNotify={onNotify}
      />

      {/* 1080p YouTube Karaoke Studio & Video Generator Modal */}
      <KaraokeStudioModal
        isOpen={showKaraokeModal}
        onClose={() => setShowKaraokeModal(false)}
        instStem={stem}
        vocalStem={
          allStems?.find(
            (s) =>
              s.toLowerCase().includes('vocal') ||
              s.toLowerCase().includes('vok')
          ) || (isVocal ? stem : undefined)
        }
        lang={lang}
        onNotify={onNotify}
      />

      {/* AI Audio Restoration & Super-Resolution Modal */}
      <RestoreModal
        isOpen={showRestoreModal}
        onClose={() => setShowRestoreModal(false)}
        stem={stem}
        lang={lang}
        onNewStemCreated={onNewStemCreated}
        onNotify={onNotify}
      />

      {/* Synchronized A/B Quality Comparison Modal */}
      {counterpartStem && (
        <ABCompareModal
          isOpen={showABCompareModal}
          onClose={() => setShowABCompareModal(false)}
          originalFile={isRestoredStem ? counterpartStem : stem}
          restoredFile={isRestoredStem ? stem : counterpartStem}
          lang={lang}
        />
      )}
    </div>
  );
};
