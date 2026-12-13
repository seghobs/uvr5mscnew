const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../frontend/node_modules/typescript');
function load(file, extras = {}) {
  const ctx = { exports: {}, require:id=>id==='./syllable-timing'?load('frontend/src/lib/syllable-timing.ts'):require(id), console, Promise, AbortController, DOMException, setTimeout, clearTimeout, ...extras };
  vm.createContext(ctx);
  vm.runInContext(ts.transpile(fs.readFileSync(file, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }), ctx);
  return ctx.exports;
}

async function main() {
  const {pickKaraokeLayer}=load('frontend/src/lib/karaoke-design.ts');
  const offset=(dx,dy)=>({inverse:()=>({transformPoint:({x,y})=>({x:x-dx,y:y-dy})})});
  const stack=[
    {id:'stage',box:[0,0,300,200],matrix:offset(0,0)},
    {id:'active',box:[40,30,110,40],matrix:offset(100,20)},
  ];
  assert.equal(pickKaraokeLayer(stack,160,65),'active');
  assert.equal(pickKaraokeLayer(stack,50,50),'stage');
  assert.equal(pickKaraokeLayer(stack,301,201),undefined);
  const spectrum=load('frontend/src/lib/karaoke-spectrum.ts');
  for(const rate of [44100,48000]) {
    const bins=new Float32Array(1024).fill(-Infinity);
    bins[0]=0; // DC must never light the leading bars.
    assert.ok(spectrum.velocityLevels(bins,rate,2048).every(v=>v===0));
    for(let band=0;band<12;band++) {
      bins.fill(-Infinity);
      bins[Math.ceil(Math.max(40,band*100)/(rate/2048))]=-30;
      const quiet=spectrum.velocityLevels(bins,rate,2048);
      assert.equal(quiet.filter(v=>v>0).length,1);
      assert.ok(quiet[band]>0 && quiet[band]<1);
      bins[Math.ceil(Math.max(40,band*100)/(rate/2048))]=-20;
      const loud=spectrum.velocityLevels(bins,rate,2048);
      assert.ok(loud[band]>quiet[band] && loud[band]<1);
    }
  }
  const timing = load('frontend/src/lib/karaoke-timing.ts');
  assert.equal(timing.rowHandoffStart(10,8),9.44);
  assert.equal(timing.rowHandoffProgress(10,8,9.44),0);
  assert.ok(Math.abs(timing.rowHandoffProgress(10,8,9.72)-.5)<1e-8);
  assert.equal(timing.rowHandoffProgress(10,8,10),1);
  assert.equal(timing.rowHandoffStart(10,9.8),9.8);
  assert.ok(timing.rowHandoffProgress(10,9.8,9.9)>.45);
  const sung={word:'KARA',start:1,end:4,timing_source:'ctc',syllables:[{text:'ka',start:1,end:1.2,score:.9},{text:'ra',start:2,end:4,score:.9}]};
  assert.equal(timing.wordFill(sung,1.5),.5,'fill must pause in a measured syllable gap');
  assert.equal(timing.wordFill(sung,1.9),.5);
  const punctuationWord={word:'GEL,BANA',start:1,end:4,timing_source:'ctc',
    timing_parts:[{text:'GEL,',start:1,end:1.5,score:.8},{text:'BANA',start:3,end:4,score:.8}],
    timing_parts_reference:{word_text:'GEL,BANA',word_start:1,word_end:4}};
  assert.equal(timing.wordFill(punctuationWord,2),timing.wordFill(punctuationWord,2.9),'missing space after a comma must not paint across the measured breath');
  assert.equal(timing.syllablePieces({...punctuationWord,end:5}).length,0,'retiming invalidates punctuation part metadata');
  assert.equal(timing.syllablePieces({...punctuationWord,timing_parts_reference:null}).length,0,'parts require their own parent snapshot');
  assert.equal(timing.wordFill(sung,3),.75,'held final vowel follows its measured duration');
  assert.equal(timing.wordFill({...sung,word:'BAŞKA'},2.5),.5,'stale syllables cannot colour changed lyrics');
  assert.equal(timing.wordFill({...sung,end:5,syllable_reference:{word_start:1,word_end:4,word_text:'KARA'}},3),.5,'retiming a word invalidates its old internal syllable map');
  const inferred={word:'SON',start:3,end:4,timing_source:'repeat_inferred',probability:null,needs_review:false,timing_reference:{row_ids:['earlier'],anchor_words:3,method:'matching_verse_tempo'}};
  const inferredRow={text:'SON',start:3,end:4,words:[inferred]};
  assert.equal(timing.timingIssues([inferredRow]).length,0);
  assert.equal(timing.wordFillWithNeighbors(inferred,3.5),.5);
  assert.equal(timing.videoSegments([inferredRow])[0].words[0].timing_source,'repeat_inferred');
  assert.equal(JSON.stringify(timing.importProject(timing.serializeProject([inferredRow]))[0].words[0]),JSON.stringify(inferred));
  const handoff={start:160.98,end:163.78,text:'GÖNÜL',words:[{word:'GÖNÜL',start:160.98,end:161.52,timing_source:'ctc'}]};
  const motion=timing.rowMotion(handoff,true);
  assert.ok(Math.abs(motion.enter-160.13)<1e-8);
  assert.equal(timing.rowPose(handoff,motion,160.98).offset,0);
  assert.equal(timing.rowPose(handoff,motion,160.98).opacity,1);
  assert.equal(timing.wordFillWithNeighbors(handoff.words[0],160.90),0);
  assert.ok(timing.rowPose(handoff,motion,160.3).offset<0);
  assert.equal(timing.rowPose(handoff,motion,160.65).offset,0);
  assert.equal(timing.rowPose(handoff,motion,160.65).scale,1);
  assert.equal(timing.rowPose(handoff,motion,motion.end),null);
  assert.equal(timing.rowPose(handoff,motion,handoff.end-.01).scale,1);
  assert.ok(timing.rowPose(handoff,motion,Math.max(handoff.end,motion.leave)+.24).scale<1);
  const metadata=load('frontend/src/lib/song-metadata.ts');
  assert.equal(metadata.parseSongMetadata('Kara Yazı (Ahmet Kaya)').artist,'Ahmet Kaya');
  assert.equal(metadata.parseSongMetadata('Kara Yazı (Ahmet Kaya)').title,'Kara Yazı');
  assert.equal(JSON.stringify(metadata.parseSongMetadata('Ahmet Kaya - Kara Yazı (Official Audio)')),JSON.stringify({artist:'Ahmet Kaya',title:'Kara Yazı'}));
  assert.equal(metadata.parseSongMetadata('Gözleri Fettan Güzel (Müslüm Gürses) Official Audio #müzik').artist,'Müslüm Gürses');
  assert.equal(timing.preferLyricDraft({segments:[{}]}, {segments:[{}]}),false);
  assert.equal(timing.preferLyricDraft({segments:[{}]},null),true);
  assert.equal(timing.preferLyricDraft({segments:[{}]},{segments:[],updated_at:'2026-10-14T00:00:00Z'}),false);
  assert.equal(timing.preferLyricDraft({segments:[{}],modifiedAt:2000},{segments:[{}],updated_at:'1970-01-01T00:00:01Z'}),true);
  assert.equal(timing.preferLyricDraft({segments:[{}],modifiedAt:500},{segments:[{}],updated_at:'1970-01-01T00:00:01Z'}),false);
  assert.equal(timing.preferLyricDraft({segments:[{}],modifiedAt:Date.now(),baseRevision:'4'},{segments:[{}],revision:'5'}),false,'newer local clock cannot override a different server revision');
  assert.equal(timing.preferLyricDraft({segments:[],baseRevision:'5'},{segments:[{}],revision:'5'}),true,'intentional empty draft is recoverable');
  const partial={start:1,end:4,text:'HEY GÖNÜL GENE',words:[{word:'HEY',start:1,end:1,timing_source:'estimated',needs_review:true},{word:'GÖNÜL',start:2,end:3,timing_source:'ctc'},{word:'GENE',start:3.2,end:4,timing_source:'ctc'}]};
  const shown=timing.videoSegments([partial])[0];
  assert.equal(shown.words.length,3);
  assert.equal(timing.renderTimingIssues([shown]).length,0);
  assert.ok(timing.timingIssues([shown]).length,'unbound words remain visible for review');
  const stalePlaceholder={start:195,end:196.86,text:'Dil disoje',words:[
    {word:'Dil',start:152.345,end:152.345,timing_source:'estimated',needs_review:true},
    {word:'disoje',start:195,end:196.86,timing_source:'ctc',needs_review:true},
  ]};
  assert.equal(timing.renderTimingIssues([stalePlaceholder]).length,0);
  assert.equal(timing.renderTimingIssues([{...stalePlaceholder,words:[{...stalePlaceholder.words[0],timing_source:'manual'}]}]).length,1);
  const overlap={...partial,words:partial.words.map(w=>({...w}))};overlap.words[2].start=2.8;
  assert.match(timing.renderTimingIssues([overlap])[0],/Satır 1, kelime 3/);
  assert.ok(timing.renderTimingIssues([{...partial,words:[{word:'wrong',start:1,end:2}]}]).length);
  assert.equal(JSON.stringify(timing.timingIssueTarget('Satır 17, kelime 1: geçersiz kelime süresi')),JSON.stringify({row:16,word:0}));
  assert.equal(timing.timingIssueTarget('Satır 9: geçersiz satır süresi').row,8);
  assert.equal(timing.wordFillWithNeighbors(shown.words[1],2.5,shown.words[0],shown.words[2]),.5);
  assert.equal(JSON.stringify(timing.soloWindows([
    {start:5,end:10,text:'Bir'}, {start:20,end:25,text:'İki'},
  ],35)), JSON.stringify([[0,5],[10.35,20],[27,35]]));
  assert.equal(timing.soloWindows([{start:1,end:10,text:'Bir'}],12).length,0);
  assert.equal(timing.rowDisplayEnd({text:'SOLO...',start:0,end:10},false,12),10);
  assert.equal(timing.soloWindows([{text:'SÖZ',start:20,end:22,alignment_mode:'supplied_ctc'}],60).length,0);
  const tinyOverlap = [
    {text:'DUR',start:85,end:91.6,words:[{word:'DUR',start:85,end:91.6,needs_review:true}]},
    {text:'AY',start:91.59997732426304,end:92,words:[{word:'AY',start:91.59997732426304,end:92}]}
  ];
  const repaired = timing.repairTiming(tinyOverlap);
  assert.equal(repaired[0].words[0].end,tinyOverlap[1].words[0].start);
  assert.equal(tinyOverlap[0].words[0].end,91.6);
  assert.equal(repaired[0].words[0].needs_review,true);
  assert.equal(timing.timingIssues(repaired,false).length,0);
  assert.equal(JSON.stringify(timing.repairTiming(repaired)),JSON.stringify(repaired));
  tinyOverlap[1].words[0].start=91.5;
  assert.equal(timing.repairTiming(tinyOverlap)[0].words[0].end,91.6);
  assert.ok(timing.timingIssues(timing.repairTiming(tinyOverlap),false).length);
  const word = { word: 'örnek', start: 1.25, end: 1.75 };
  assert.equal(timing.wordFill(word, 1.249999), 0);
  assert.equal(timing.wordFill(word, 1.25), 0);
  assert.equal(timing.wordFill(word, 1.5), .5);
  assert.equal(timing.wordFill(word, 1.75), 1);
  assert.equal(timing.wordFill({...word, needs_review: true}, 1.5), .5);
  assert.equal(timing.wordFill({...word, timing_source:'estimated'}, 1.5), .5);
  assert.equal(timing.wordFill({...word, needs_review:true}, 1.249999), 0);
  assert.equal(timing.wordFill(word,1.5,1.3),0);
  assert.equal(timing.wordFill(word,1.5,0,1.6),0);
  const lastBound = {word:'GERİYO.',start:98.84083,end:99.40083};
  const unboundNext = {word:'BENİ',start:99.089533,end:99.089533,timing_source:'estimated'};
  const preceding = {word:'DE',start:98.52083,end:98.84083};
  const halfway = (lastBound.start+lastBound.end)/2;
  assert.ok(Math.abs(timing.wordFillWithNeighbors(lastBound,halfway,preceding,unboundNext)-.5)<1e-10);
  assert.equal(timing.wordFillWithNeighbors(lastBound,99.40083,preceding,unboundNext),1);
  assert.equal(timing.wordFillWithNeighbors(lastBound,98,preceding,unboundNext),0);
  assert.equal(timing.wordFillWithNeighbors(lastBound,halfway,preceding,{...unboundNext,end:100}),0);
  assert.equal(timing.wordFillWithNeighbors(unboundNext,100,preceding),0);
  assert.equal(timing.wordFillWithNeighbors(word,1.5,{word:'boş',start:1.6,end:1.6}),.5);
  const uncertain = {word:'İnadını', start:14.868256658595644, end:15.588692493946734, needs_review:true};
  assert.ok(Math.abs(timing.wordFill(uncertain,(uncertain.start+uncertain.end)/2)-.5)<1e-10);
  assert.ok(timing.timingIssues([{start:uncertain.start,end:uncertain.end,text:'İnadını',words:[uncertain]}]).length);
  assert.equal(timing.timingIssues([{start:uncertain.start,end:uncertain.end,text:'İnadını',words:[uncertain]}],false).length,0);
  assert.ok(timing.timingIssues([{start:uncertain.start,end:uncertain.end,text:'İnadını',words:[{...uncertain,end:uncertain.start}]}],false).length);
  const segments = [{ start: 1, end: 2, text: 'örnek', words: [word] }];
  assert.equal(timing.uppercaseLyric('i ı içe ışık dünya şişe'), 'İ I İÇE IŞIK DÜNYA ŞİŞE');
  const capitalized = timing.uppercaseLyrics(segments);
  assert.equal(capitalized[0].text,'ÖRNEK');
  assert.equal(capitalized[0].words[0].word,'ÖRNEK');
  assert.equal(capitalized[0].words[0].start,word.start);
  assert.equal(capitalized[0].words[0].end,word.end);
  assert.equal(capitalized[0].words[0].needs_review,word.needs_review);
  assert.equal(segments[0].text,'örnek');
  assert.equal(JSON.stringify(timing.importProject(timing.serializeProject(segments))), JSON.stringify(segments));
  assert.equal(JSON.stringify(timing.preserveWords([word])), JSON.stringify([word]));
  const originalWords = [
    {word:'İnadını',start:1,end:2}, {word:'bırak',start:3,end:4}, {word:'beni',start:5,end:6}
  ];
  const corrected = timing.reconcileWords(originalWords,'İnadına bırak beni');
  assert.equal(corrected[0].word,'İnadına');
  assert.equal(corrected[0].start,1);
  assert.equal(corrected[0].end,2);
  assert.equal(corrected[0].needs_review,true);
  assert.equal(JSON.stringify(corrected.slice(1)),JSON.stringify(originalWords.slice(1)));
  const inserted = timing.reconcileWords(originalWords,'İnadını bırak da beni');
  assert.equal(inserted[2].word,'da');
  assert.equal(inserted[2].start,inserted[2].end);
  assert.equal(inserted[3].start,5);
  const removed = timing.reconcileWords(originalWords,'İnadını beni');
  assert.equal(removed[1].start,5);
  assert.equal(timing.reconcileWords(originalWords,'').length,0);
  assert.equal(originalWords[0].word,'İnadını');
  assert.equal(timing.timingIssues(segments).length, 0);
  assert.ok(timing.timingIssues([{...segments[0], text: 'başka metin'}]).length);
  let release;
  const writes = [];
  const first = timing.enqueueLyricsSave(() => new Promise(resolve => { release = () => { writes.push(1); resolve(); }; }));
  const second = timing.enqueueLyricsSave(async () => { writes.push(2); });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, []); release(); await Promise.all([first, second]);
  assert.deepEqual(writes, [1, 2]);
  await timing.enqueueLyricsSave(async () => { throw Error('offline'); }).catch(() => {});
  await timing.enqueueLyricsSave(async () => writes.push(3));
  assert.deepEqual(writes, [1, 2, 3]);

  const sources = [];
  function buffer(channels, length, rate) {
    const data = Array.from({length: channels}, () => new Float32Array(length));
    return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: c => data[c], copyToChannel: (input, c) => data[c].set(input) };
  }
  const input = buffer(2, 4000, 1000);
  for (let c = 0; c < 2; c++) input.getChannelData(c).forEach((_, i, a) => a[i] = i < 1250 ? -1 : i < 1750 ? .5 : 1);
  let context;
  class AudioContext {
    constructor() { context = this; }
    currentTime = 50; destination = {};
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    decodeAudioData() { return Promise.resolve(input); }
    createBuffer(...args) { return buffer(...args); }
    createBufferSource() { const s = { connect() {}, disconnect() {}, start() {}, stop() { s.stopped = true; } }; sources.push(s); return s; }
  }
  const {WordPlayer, sampleRange, checkWordInterval} = load('frontend/src/lib/word-player.ts', { AudioContext, fetch: async () => ({ok: true, arrayBuffer: async () => new ArrayBuffer(0)}) });
  assert.deepEqual(Array.from(sampleRange(1.2501, 1.7499, 1000, 4000)), [1251, 1749]);
  assert.throws(() => checkWordInterval(word, 0, 1.5));
  assert.doesNotThrow(() => checkWordInterval({...word, needs_review:true}));
  assert.doesNotThrow(() => checkWordInterval({...word, timing_source:'estimated'}));
  assert.equal(timing.wordFill({...word, needs_review:true},1.5),.5);
  const player = new WordPlayer();
  await player.prepare('/vocal');
  let ended = 0;
  await player.play('/vocal', word.start, word.end, () => ended++);
  assert.equal(sources[0].buffer.length, 500);
  for (let c = 0; c < 2; c++) assert.ok(sources[0].buffer.getChannelData(c).every(x => x === .5));
  // No next-word samples exist in the clip, even if onended is delayed.
  await player.play('/vocal', 2, 2.2, () => ended++);
  assert.equal(sources[0].stopped, true);
  assert.equal(sources[0].onended, null);
  sources[1].onended(); assert.equal(ended, 0);
  context.currentTime = 51;
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(ended, 1);
  player.dispose();
  // Exercise the component's real click handler: a rejected word must silence
  // the previously playing word and the main audio, rather than let them leak.
  const component = ts.createSourceFile('modal.tsx', fs.readFileSync('frontend/src/components/KaraokeStudioModal.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(component) === 'playWord') handler = node.initializer.getText(component);
    ts.forEachChild(node, visit);
  }
  visit(component);
  assert.ok(handler);
  const handlers = {};
  function collect(node) {
    if (ts.isVariableDeclaration(node) && ['playRow','playLine','handleWordTimeChange'].includes(node.name.getText(component))) {
      handlers[node.name.getText(component)] = node.initializer.getText(component);
    }
    ts.forEachChild(node, collect);
  }
  collect(component);
  let rowPlayed, wordPlayed, editStopped = false, editPaused = false;
  const editContext = {
    setShowListeningReview:value=>assert.equal(value,false),
    applyEditedWordTimes:timing.applyEditedWordTimes,
    editedPlaybackStartRef:{current:null},loopLineRef:{current:null},setLoopLineIndex:()=>{},
    activeTab:'lyrics', expandedWordRow:0, selectedWordIndex:1,
    segments:[{start:4.777,end:47,text:'SÖYLE YAĞMUR',words:[
      {word:'SÖYLE',start:4.777,end:5}, {word:'YAĞMUR',start:5,end:46.241}]}],
    getSegmentWords:seg=>seg.words,
    playWord:(...args)=>{wordPlayed=args;}, playLine:index=>{rowPlayed=index;},
    stopWordPreview:()=>{editStopped=true;},
    audioRef:{current:{currentTime:0,pause:()=>{editPaused=true;}}},
    wordPreviewEndRef:{current:5},linePreviewEndRef:{current:47},
    setActivePlayingIndex:()=>{},setIsPlaying:()=>{},setCurrentTime:()=>{},triggerAutoSave:()=>{},
  };
  editContext.setSegments = update => {editContext.segments=update(editContext.segments);};
  vm.createContext(editContext);
  for (const [name, body] of Object.entries(handlers)) {
    if (name === 'playLine') continue;
    vm.runInContext(ts.transpile(`globalThis.${name} = ${body}`,{target:ts.ScriptTarget.ES2020}),editContext);
  }
  editContext.handleWordTimeChange(0,1,'start',44.610);
  assert.equal(editStopped,true);
  assert.equal(editPaused,true);
  assert.equal(editContext.audioRef.current.currentTime,44.610);
  assert.equal(editContext.segments[0].words[1].start,44.610);
  assert.equal(editContext.segments[0].start,4.777);
  editContext.playRow(0);
  assert.equal(wordPlayed,undefined);
  assert.equal(rowPlayed,0);
  editContext.expandedWordRow=null;
  editContext.playRow(0);
  assert.equal(rowPlayed,0);
  // Real stale-envelope case: the row still starts at 4.777, all words moved
  // to 44s, and the second word overlaps the first. Whole-row audition must
  // never seek back to the stale intro.
  const stale = {start:4.777,end:49.283,text:'SÖYLE YAĞMUR',words:[
    {word:'SÖYLE',start:44.777,end:45.545}, {word:'YAĞMUR',start:44.610,end:46.241}]};
  assert.equal(timing.rowPlaybackRange(stale).start,44.610);
  assert.equal(timing.rowPlaybackRange(stale).end,46.241);
  assert.equal(timing.rowPlaybackRange({start:3,end:4,text:'x'}).start,3);
  const lineContext = {
    setShowListeningReview:value=>assert.equal(value,false),
    loopLineRef:{current:1},setLoopLineIndex:()=>{},
    editedPlaybackStartRef:{current:null},
    segments:[stale], stopWordPreview:()=>{},rowPlaybackRange:timing.rowPlaybackRange,
    audioRef:{current:{currentTime:0,play:()=>Promise.resolve(),pause:()=>{}}},
    activePlayingIndex:null,isPlaying:false,loopLineIndex:null,
    wordPreviewEndRef:{current:null},linePreviewEndRef:{current:null},
    setActivePlayingWord:()=>{},setActivePlayingIndex:()=>{},setCurrentTime:()=>{},
  };
  vm.createContext(lineContext);
  vm.runInContext(ts.transpile(`globalThis.playLine = ${handlers.playLine}`,{target:ts.ScriptTarget.ES2020}),lineContext);
  lineContext.playLine(0);
  assert.equal(lineContext.audioRef.current.currentTime,44.610);
  assert.equal(lineContext.linePreviewEndRef.current,46.241);
  editContext.expandedWordRow=0;
  editContext.activeTab='verify';
  rowPlayed=undefined;
  editContext.playRow(0);
  assert.equal(rowPlayed,0);
  const clicked = {...word, end:word.start, needs_review: true};
  let previousPlaying = true, mainPlaying = true, warning = '';
  const clickContext = {
    setShowListeningReview:value=>assert.equal(value,false),
    editedPlaybackStartRef:{current:null},
    loadingLyrics: false, segments: [{words:[clicked]}], activePlayingWord: {segIdx:0,wordIdx:1},
    wordPlayerRef: {current:{playing:true}},
    stopWordPreview: () => { previousPlaying = false; },
    audioRef: {current:{pause: () => {mainPlaying = false;}}},
    linePreviewEndRef:{current:2}, setActivePlayingIndex:()=>{}, setIsPlaying:()=>{},
    wordRequestRef:{current:0}, checkWordInterval,
    onNotify:(_kind,_title,message)=>{warning = message;},
  };
  vm.createContext(clickContext);
  vm.runInContext(ts.transpile(`globalThis.clickWord = ${handler}`, {target:ts.ScriptTarget.ES2020}),clickContext);
  await clickContext.clickWord(0,0);
  assert.equal(previousPlaying, false);
  assert.equal(mainPlaying, false);
  assert.ok(warning.includes('geçersiz'));
  // A valid but uncertain interval must reach the player without clearing its
  // review flag or certifying it for export.
  clicked.end = word.end;
  let previewed;
  clickContext.vocalStem = 'vocal.wav';
  clickContext.setCurrentTime = () => {};
  clickContext.setActivePlayingWord = () => {};
  clickContext.wordPlayerRef.current.play = async (url,start,end) => {previewed = [url,start,end]; return true;};
  await clickContext.clickWord(0,0);
  assert.deepEqual(previewed, ['/output/vocal.wav',word.start,word.end]);
  assert.equal(clicked.needs_review,true);
  clickContext.segments = [{words:[{...word,end:1.4},clicked]}];
  clickContext.activePlayingWord = null;
  warning='';
  await clickContext.clickWord(0,1);
  assert.deepEqual(previewed, ['/output/vocal.wav',word.start,word.end]);
  assert.ok(warning.includes('komşu kelime'));
  console.log('PASS: word boundaries, no early fill, lossless import/export, ordered saves, sample-isolated playback, rapid clicks');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
