// Local, account-free prototypes. The app, service screens and cue credits are
// simulated. Only our bundled Signal Run recording can play in this study.
(() => {
'use strict';
const $=id=>document.getElementById(id),app=$('app'),audio=$('sample-audio');
const {format}=CheckpointRules;
const storage='cue-study/v1';
const catalog=CheckpointCatalog;
const titles={single:'Copy a song link',paste:'Copy a playlist link',share:'Send with Share',browse:'Browse my library',
  sync:'Connect an account',snapshot:'Import a copy',follow:'Follow Now Playing',creator:'Open a creator link',saved:'Saved playlist'};
const modes={auto:'Load matching cues',suggest:'Ask before loading',choose:'Choose a cue sheet',manual:'Mark it myself'};
const pairs={
  cues:['Automatic or opt-in cues',['saved','auto'],['saved','suggest']],
  choice:['Automatic or choose a sheet',['saved','auto'],['saved','choose']],
  manual:['Shared or personal setup',['saved','auto'],['saved','manual']],
  handoff:['Copy a link or use Share',['paste','auto'],['share','auto']],
  library:['Browse or import a copy',['browse','auto'],['snapshot','auto']],
  account:['Sync or import a copy',['sync','auto'],['snapshot','auto']],
  access:['Play here or follow playback',['browse','auto'],['follow','auto']],
  scope:['One track or a full playlist',['single','auto'],['paste','auto']],
  invite:['Creator link or playlist link',['creator','auto'],['paste','auto']]
};
const rows=[
  {key:'file:42e3303dbb1f6bca2b48e2ce5664dbab104b352e94a8e36c52242db9176e555c',title:'Signal Run',artist:'Song Checkpoints'},
  {key:'file:'+'a'.repeat(64),title:'Daybreak',artist:'Demo selection'},
  {key:'file:'+'b'.repeat(64),title:'Signal Run',artist:'Alternate edit'}
].map(x=>({...x,durationMs:80000}));
const make=(name,index,points)=>catalog.indexPack({format:catalog.format,name,tracks:[
  {key:rows[index].key,durationMs:80000,points:points.map(([time,label])=>({time,label}))}
]});
const creator=make('Creator · Song Checkpoints',0,[[16,'Drums'],[32,'Marimba'],[48,'Full band'],[64,'Piano']]);
const crowd=make('Community · Reviewed',1,[[8,'First verse'],[26,'Hook'],[60,'Break']]);
const alternate=make('Community · Reviewed',0,[[16,'Rhythm'],[32,'Marimba'],[64,'Keys']]);
const icon=(id,cls='')=>'<svg aria-hidden="true" class="'+cls+'"><use href="#'+id+'"/></svg>';
const esc=value=>String(value).replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[s]);
const btn=(id,label,style='primary',glyph='',more='')=>'<button class="'+style+'" data-id="'+id+'" '+more+'>'+label+(glyph?icon(glyph):'')+'</button>';
const panel=(id,glyph,label,help='')=>btn(id,icon(glyph)+'<span>'+label+(help?'<small>'+help+'</small>':'')+'</span>','action-line','arrow');
const mark='<span class="brand">'+icon('waves')+'Checkpoints</span>';
const heading=(title,id='done',label='Done')=>'<nav>'+mark+btn(id,label,'quiet')+'</nav><h1>'+title+'</h1>';
const art=(cls='')=>'<div class="cover '+cls+'" aria-hidden="true"></div>';
const options=(values,selected)=>Object.entries(values).map(([key,v])=>'<option value="'+key+'" '+(key===selected?'selected':'')+'>'+esc(Array.isArray(v)?v[0]:v)+'</option>').join('');
let activity=null,stage='',pairID='cues',active=null,ephemeral=[],memoryOnly=false;
let soundTicket=0,limitTimer,stopTimer,lastAudio='',downloadLink=null;
// Our private static host can return the whole file as application/octet-stream,
// even for a byte-range request. A typed Blob makes the original demo seekable.
// Only the bundled file is read. No provider URL is accepted here.
let demoReady=false,demoFailed=false;
const originalSrc=audio.getAttribute('src');
async function prepare(){
  const src=audio.getAttribute('src');
  if(src?.startsWith('data:audio/')||location.protocol==='file:'){demoReady=true;return;}
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
    if(!src||!/^[-a-zA-Z0-9]+\.m4a$/.test(src))throw Error();
    const response=await fetch(src,{signal:controller.signal});
    if(!response.ok)throw Error();
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength<1024||bytes.byteLength>3000000||
      String.fromCharCode(...new Uint8Array(bytes,4,4))!=='ftyp')throw Error();
    audio.src=URL.createObjectURL(new Blob([bytes],{type:'audio/mp4'}));
    audio.preload='metadata';
    audio.load();demoReady=true;
  }catch{demoFailed=true}finally{clearTimeout(timeout)}
}
const prepared=prepare();
const idb=()=>crypto.getRandomValues(new Uint32Array(2)).join('-');
function records(){
  if(memoryOnly)return ephemeral;
  try{
    const existing=JSON.parse(localStorage.getItem(storage)||'[]');
    if(!Array.isArray(existing))throw Error();
    return existing.filter(s=>s&&Object.hasOwn(pairs,s.pair)&&Array.isArray(s.results)&&s.results.length===2&&
      s.results.every(r=>r&&Object.hasOwn(titles,r.entry)&&Object.hasOwn(modes,r.mode)&&[1,2,3,4,5].includes(r.ease)&&
       [r.actions,r.errors,r.ms].every(v=>Number.isSafeInteger(v)&&v>=0)));
  }catch{memoryOnly=true;return ephemeral;}
}
function store(list){
  ephemeral=list;
  if(memoryOnly)return;
  try{if(list.length)localStorage.setItem(storage,JSON.stringify(list));else localStorage.removeItem(storage)}
  catch{memoryOnly=true}
}
function render(html){
  app.innerHTML=html;
  window.scrollTo(0,0);
  const focus=app.querySelector('h1,h2');
  if(focus){focus.tabIndex=-1;focus.focus({preventScroll:true})}
}
function home(){
  stopAudio();
  if(downloadLink){URL.revokeObjectURL(downloadLink);downloadLink=null;}
  activity=active=null;stage='home';
  const n=records().length;
  render('<nav>'+mark+btn('results','Results'+(n?' · '+n:''),'quiet','chart')+'</nav>'+
    '<section class="hero"><div class="record" aria-hidden="true"></div><div class="eyebrow">Playlist lab</div>'+
    '<h1>One song.<br>Two ways in.</h1><p>Try the same listening task twice. Pick the route you’d keep.</p></section>'+
    '<section class="pair-fields"><label for="pair">Compare two designs</label><select id="pair">'+options(pairs,pairID)+'</select>'+
    btn('start','Start comparison','primary','arrow')+
    '<p class="fine">Two short rounds. This device saves actions, time, ratings and your choice after you finish. No names or uploads.</p></section>'+
    '<section class="single"><h2>Try one design</h2>'+
    '<label for="entry-choice">How do you start?</label><select id="entry-choice">'+options(titles,'share')+'</select>'+
    '<label for="mode-choice">What happens on first play?</label><select id="mode-choice">'+options(modes,'auto')+'</select>'+
    btn('explore','Try this route','line','play')+'</section>'+
    '<p class="fine">This is a simulation. Access prompts, playlists and community credits are examples. Tap a cue to hear a short part of our original demo. Nothing connects to your accounts.</p>'+
    (location.protocol==='file:'?'':'<a class="external" href="soundcloud.html">Open the real SoundCloud player '+icon('arrow')+'</a>'));
}
function newRound(entry,mode,warm=false){
  stopAudio();
  active={entry,mode,assigned:mode,warm,start:performance.now(),actions:[],errors:0,wrong:0,index:0,time:0,marks:{},choice:{},applied:{},feedback:'',effective:entry};
  const first={single:'source',paste:'source',share:'source',browse:'device',sync:'connect',snapshot:'import',follow:'source',creator:'invite',saved:'return'};
  screen(warm?(entry==='follow'?'source':'return'):first[entry]);
}
function study(){
  pairID=$('pair').value;
  // A random starting order, then balance AB and BA among completed pairs on
  // this device. There are no persistent participant IDs or sign-in screens.
  const orders=records().filter(s=>s.pair===pairID);
  const balance=orders.reduce((n,s)=>n+(s.reversed?1:-1),0);
  const reversed=balance===0?!!(crypto.getRandomValues(new Uint8Array(1))[0]%2):balance<0;
  const sequence=pairs[pairID].slice(1);
  if(reversed)sequence.reverse();
  activity={id:idb(),pair:pairID,reversed,results:[],sequence};
  newRound(...sequence[0]);
}
const tags={source:'Music app',link:'Song Checkpoints',return:'Recent',invite:'Shared by the artist',handoff:'Share',copied:'Music app',
  device:'Song Checkpoints',connect:'Song Checkpoints',import:'Song Checkpoints',login:'Music account',permission:'Access request',
  denied:'Access declined',lists:'Your playlists',confirm:'Import playlist',playing:'Music app',selectSheet:'Checkpoints'};
function header(){
  const title=activity?'Round '+(activity.results.length+1)+' of 2':active.warm?'Return visit':'Practice';
  return '<nav><span class="brand" id="study-title">'+icon('waves')+title+'</span>'+btn('exit','Exit','quiet','close')+'</nav>'+
    '<div class="goal">'+icon('notes')+'<div>Jump to <strong>Marimba at 0:32</strong> in <b>Signal Run</b> from Night Drive.</div></div>';
}
function album(title='Night Drive',details='3 tracks · Demo playlist',cls='large'){
  return '<div class="row now">'+art(cls)+'<div><h1>'+title+'</h1><small>'+details+'</small></div></div>';
}
const hint=(text)=>'<p class="fine">'+text+'</p>';
const taskEnd=()=>'<div class="tools">'+(activity?btn('give-up','I’m stuck','quiet'):btn('restart','Start over','quiet')+btn('home','All designs','quiet'))+'</div>'+
  '<div class="fine center tag demo-note">'+icon('screen')+'Simulated screens · No account access</div>';
function source(){
  const type=active.effective, single=type==='single';
  return album()+ (type==='follow'?btn('play-current','Play Night Drive','primary','play'):
    single?hint('This player accepts one recording at a time.'):btn('share-list','Share playlist','primary','share'))+
    '<div class="gap">'+rows.map((r,i)=>'<div class="track space"><div class="row">'+art('tiny '+['','alt','other'][i])+
      '<div><strong>'+r.title+'</strong><small>'+r.artist+'</small></div></div>'+
      (single?btn('share-'+(i?'other':'track'),'','icon','share','aria-label="Share '+r.title+' by '+r.artist+'"'):
      '<small>1:20</small>')+'</div>').join('')+'</div><p id="feedback" role="status"></p>';
}
function content(name){
  const s=active,entry=s.effective;
  switch(name){
    case 'source':return source();
    case 'return':return '<h1>Listen again</h1><p>On this device</p>'+panel('resume','play',entry==='single'?'Signal Run':'Night Drive',
      entry==='single'?'Saved track':entry==='snapshot'?'Saved copy · 3 tracks':'Playlist · 3 tracks');
    case 'handoff':return album(entry==='single'?'Signal Run':'Night Drive',entry==='single'?'Track link':'Playlist link')+
      (entry==='share'?panel('extension','waves','Song Checkpoints','Open the whole playlist'):panel('copy','link','Copy link'));
    case 'copied':return album('Link copied','Ready to paste')+panel('switch','waves','Open Checkpoints','Switch apps');
    case 'link':return '<h1>Open a link</h1><p>Use the link you copied from your music app.</p>'+
      (!s.pasted?btn('paste','Paste link','line','link'):album(entry==='single'?'Signal Run':'Night Drive','Link ready','tiny'))+
      btn('open','Open in player','primary','play',s.pasted?'':'disabled');
    case 'invite':return album('Night Drive','A playlist with checkpoints')+hint('From a creator you already trust.')+btn('creator-link','Open Night Drive','primary','arrow');
    case 'device':return '<h1>Music on this phone</h1><p>Choose a playlist already in your library.</p>'+panel('library','book','Browse my library');
    case 'connect':return '<h1>Connect a service</h1><p>Your playlists stay up to date as you edit them in the music app.</p>'+panel('connect','link','Connect music account');
    case 'import':return '<h1>Bring a playlist</h1><p>Pick a playlist to copy into Checkpoints.</p>'+panel('import','book','Import a playlist');
    case 'login':return '<h1>Choose your account</h1><p>Simulated account picker. No password needed.</p>'+panel('account','people','Demo listener','Continue with this account');
    case 'permission':return '<h1>Allow '+(entry==='follow'?'playback control':'library access')+'?</h1><p>'+
      (entry==='follow'?'See what’s playing and jump to moments in your music app.':'Read your songs and playlists to match saved checkpoints.')+
      '</p>'+btn('allow','Allow')+btn('deny','Don’t allow','line')+hint('Simulation only. Your device settings won’t change.');
    case 'denied':return '<h1>Your library stays private</h1><p>You can still open one public playlist.</p>'+btn('use-link','Use a public link','primary','link');
    case 'lists':return '<h1>Playlists</h1><div class="gap">'+panel('select','notes','Night Drive','3 tracks')+
      panel('not-target','notes','Weekend','12 tracks')+panel('not-target','notes','Deep focus','8 tracks')+
      '</div><p id="feedback" role="status"></p>';
    case 'confirm':return album()+hint('This saves a copy of the list. Changes in your music app won’t follow it. No audio is copied.')+
      btn('confirm-import','Save and open','primary','check');
    case 'playing':return album('Signal Run','Now playing · Night Drive')+panel('switch','waves','Open Checkpoints','Switch apps');
    case 'selectSheet':return '<h1>Which checkpoints?</h1><p>Both sets match this recording.</p>'+
      panel('creator-sheet','waves','Creator','Drums, Marimba, Full band, Piano')+panel('community-sheet','people','Community','Rhythm, Marimba, Keys');
    case 'player':return player();
  }
  return '';
}
function screen(name){
  stage=name;
  const label=tags[name]||('Night Drive'+(active.effective==='single'?' · Single track':''));
  render(header()+'<section class="stage"><div class="eyebrow">'+esc(label)+'</div>'+content(name)+'</section>'+taskEnd());
}
function resolve(){
  const a=active,n=a.index;
  const base=a.choice[n]==='alternate'?alternate:n===0?creator:crowd;
  const waiting=a.mode!=='auto'&&!a.applied[n];
  const hit=catalog.resolve(rows[n],{accepted:base,personal:a.marks[n],muted:waiting});
  return {hit,available:!!catalog.match(base,rows[n])};
}
function player(){
  const s=active,n=s.index,rec=rows[n];
  const {hit,available:matched}=resolve();
  const available=matched&&!s.manual?.[n];
  const multi=s.effective!=='single';
  let body=album(rec.title,rec.artist,['','alt','other'][n]);
  if(multi)body+='<div class="queue">'+btn('previous-song',icon('next','prev'),'','','aria-label="Previous song" '+(!n?'disabled':''))+
   '<small>Song '+(n+1)+' of '+rows.length+'</small>'+btn('next-song','','','next','aria-label="Next song" '+(n===rows.length-1?'disabled':''))+'</div>';
  if(hit.points.length){
    body+='<p id="origin">'+esc(hit.name)+'</p>';
    body+=hit.points.map((c,i)=>btn('cue-'+i,icon('play')+esc(c.label||'My checkpoint')+'<span class="at">'+format(c.time,false)+'</span>','cue-row')).join('');
  }else if(available&&s.mode==='suggest'){
    body+='<p id="origin">Creator checkpoints available</p>'+btn('apply','Use these checkpoints','primary','check')+btn('skip','Add my own','line');
  }else if(available&&s.mode==='choose'&&n===0){
    body+='<p id="origin">Two exact matches</p>'+btn('choose','Choose checkpoints','primary','book')+btn('skip','Add my own','line');
  }else if(available&&s.mode==='choose'){
    body+='<p id="origin">Community checkpoints available</p>'+btn('apply','Use these checkpoints','primary','check');
  }else{
    body+='<p id="origin">'+(available?'Your checkpoints':s.manual?.[n]?'Your checkpoints':'No exact match · Add your own')+'</p>'+
    '<label for="scrub">Move to the moment you want</label>'+
    '<input id="scrub" type="range" class="seek" min="0" max="80" step="1" value="'+s.time+'" aria-label="Playback position">'+
    '<div class="tickrow"><output id="clock" for="scrub">'+format(s.time,false)+'</output><span>1:20</span></div>'+
    btn('mark','Drop checkpoint','primary','plus');
  }
  return body+'<p id="feedback" role="status">'+esc(s.feedback)+'</p>'+
    (n>0?hint('Silent example. Return to the first song for the listening task.'):hint('Tap a checkpoint to hear the demo.'));
}
function stopAudio(){
  ++soundTicket;clearTimeout(limitTimer);clearTimeout(stopTimer);
  audio.pause();audio.ontimeupdate=audio.onplaying=audio.onloadedmetadata=audio.onerror=null;lastAudio='';
}
function reportSound(message){
  lastAudio=message;
  if($('sound-state'))$('sound-state').textContent=message;
}
function playExcerpt(at){
  stopAudio();const ticket=soundTicket;let playing=false;
  if(!demoReady&&!demoFailed){
    reportSound('Loading the original recording…');
    prepared.then(()=>{if(ticket===soundTicket)playExcerpt(at)});
    return;
  }
  const current=()=>ticket===soundTicket;
  const fail=()=>{
    if(!current())return;
    // Some media frameworks only decode an HTTP resource. Retry our own
    // original file if this browser rejects a Blob. Never loop on a failure.
    if(audio.src.startsWith('blob:')&&!demoFailed){
      const old=audio.src;
      stopAudio();audio.src=originalSrc;URL.revokeObjectURL(old);
      playExcerpt(at);return;
    }
    stopAudio();reportSound('Silent preview · Audio unavailable. You can still compare the steps.');
  };
  if(demoFailed){fail();return;}
  const ontime=()=>{
    if(!current()||playing||audio.paused||audio.seeking||audio.readyState<2)return;
    if(audio.currentTime<at-.2||audio.currentTime>at+4){fail();return;}
    if(audio.currentTime<at+.015)return;
    playing=true;clearTimeout(limitTimer);
    reportSound('Playing the demo from '+format(at,false)+'.');
    stopTimer=setTimeout(()=>{if(current()){stopAudio();reportSound('Demo played from '+format(at,false)+'.')}},4500);
  };
  reportSound('Opening the demo…');
  audio.ontimeupdate=audio.onplaying=ontime;audio.onerror=fail;
  audio.onloadedmetadata=()=>{if(current()&&Math.abs(audio.currentTime-at)>.15)audio.currentTime=at};
  limitTimer=setTimeout(fail,5500);
  try{
    if(audio.error)audio.load();
    audio.currentTime=at;audio.play()?.catch(fail);
  }catch{fail()}
}
function count(id,kind='app'){
  active.actions.push([id,kind]);
}
function finish(ok){
  const a=active;
  const summary={entry:a.entry,mode:a.assigned,ok,warm:a.warm,actions:a.actions.length,
    errors:a.errors,wrongCues:a.wrong,ms:Math.max(0,Math.round(performance.now()-a.start)),
    path:a.actions.map(x=>x[0]),outside:a.actions.filter(x=>x[1]==='service').length,
    permissions:a.actions.filter(x=>x[1]==='permission').length,switches:a.actions.filter(x=>x[0]==='switch'||x[0]==='extension').length};
  const state='<p id="sound-state" aria-live="polite">'+esc(lastAudio)+'</p>'+
    (ok?btn('replay','Play 0:32 again','quiet','play'):'');
  if(activity){
    stage='rate';activity.results.push(summary);
    render('<nav>'+mark+'<span class="tag">Round '+activity.results.length+' of 2</span></nav>'+
      '<div class="eyebrow">'+(ok?'Jump selected':'Round stopped')+'</div><h1 id="ease">How easy was that?</h1>'+
      '<div class="rating">'+[1,2,3,4,5].map(v=>btn('ease-'+v,v,'')).join('')+'</div>'+
      '<div class="space"><small>Very difficult</small><small>Very easy</small></div><div class="gap">'+state+'</div>'+btn('exit','Discard test','quiet'));
  }else{
    stage='practice-result';
    render('<nav>'+mark+btn('done','Done','quiet')+'</nav>'+
      '<section class="stage" id="success" data-actions="'+summary.actions+'" data-at="32" data-errors="'+summary.errors+'">'+
      '<div class="eyebrow">'+(a.warm?'Return visit':'First play')+'</div><h1>Marimba · 0:32</h1>'+state+
      '<h2>'+titles[a.entry]+'</h2><p>'+modes[a.mode]+'</p>'+
      '<div class="summary"><div><strong>'+summary.actions+'</strong><small>Actions</small></div>'+
      '<div><strong>'+summary.errors+'</strong><small>Misses</small></div><div><strong>'+summary.permissions+'</strong><small>Permissions</small></div></div>'+
      hint(a.entry==='single'?'This track is in Recents. Another recording would need a separate handoff.':
        a.entry==='follow'?'Playback stays in the source app. Try another visit with permission already granted.':
        a.entry==='snapshot'?'This saved copy won’t reflect later playlist changes.':'This route can reopen the playlist from Recents.')+
      btn('repeat','Try a return visit','primary','arrow')+btn('home','Try another design','line')+'</section>'+
      hint('Actions count simulated taps and completed scrubs. Sign-in, provider delays and real wheel routing are outside this test.'));
  }
}
function rate(value){
  if(stage!=='rate')return;
  stopAudio();
  activity.results.at(-1).ease=value;
  if(activity.results.length===1){
    stage='between';
    render('<nav>'+mark+btn('exit','Exit','quiet')+'</nav><div class="eyebrow">One more round</div><h1>Same moment,<br>different route.</h1>'+
     '<p>Try to reach Marimba at 0:32 again. This time the steps may change.</p>'+btn('continue','Start round 2','primary','arrow'));
  }else{
    stage='prefer';
    render('<nav>'+mark+btn('exit','Exit','quiet')+'</nav><h1>Which would you use again?</h1>'+
      '<p>Choose before seeing your action counts.</p>'+btn('prefer-1','First route','line')+btn('prefer-2','Second route','line')+btn('prefer-0','No preference','line'));
  }
}
function comparison(n){
  if(stage!=='prefer')return;
  const {sequence,...done}=activity;
  done.preference=n;store([...records(),done]);
  const rounds=activity.results;
  activity=active=null;stage='compare';
  const same=rounds[0].entry===rounds[1].entry;
  render(heading('Your comparison')+'<section id="comparison">'+rounds.map((r,i)=>
    '<div class="result"><div class="eyebrow">Round '+(i+1)+(n===i+1?' · Your choice':'')+'</div>'+
    '<strong>'+(same?modes[r.mode]:titles[r.entry])+'</strong><p>'+
    (r.ok?'Reached 0:32':'Stopped early')+' · '+r.actions+' actions · '+(r.ms/1000).toFixed(1)+' s · Ease '+r.ease+'/5</p></div>').join('')+
    '</section><p class="fine">Timed to the jump selection or stop. Audio loading is separate. '+(memoryOnly?'This browser can only keep results until the page closes.':'Results saved on this device.')+'</p>'+
    btn('home','Another test','primary','arrow')+btn('results','View local results','line'));
}
function results(){
  stopAudio();activity=active=null;stage='results';
  const list=records();
  const groups=Object.entries(pairs).map(([key,[name,...variants]])=>{
    const set=list.filter(x=>x.pair===key);
    if(!set.length)return '';
    return '<section class="result"><div class="eyebrow">'+name+'</div>'+variants.map(([entry,mode])=>{
      const trials=set.flatMap(x=>x.results).filter(x=>x.entry===entry&&x.mode===mode);
      const done=trials.filter(x=>x.ok);
      const preferred=set.filter(s=>s.results[s.preference-1]?.entry===entry&&s.results[s.preference-1]?.mode===mode).length;
      const times=done.map(t=>t.ms).sort((a,b)=>a-b);
      const median=times.length?((times[(times.length-1)>>1]+times[times.length>>1])/2000).toFixed(1)+' s':'—';
      const ease=trials.length?(trials.reduce((n,t)=>n+t.ease,0)/trials.length).toFixed(1):'—';
      return '<strong>'+(variants[0][0]===variants[1][0]?modes[mode]:titles[entry])+'</strong>'+
        '<p class="fine">'+done.length+'/'+trials.length+' completed · '+median+' median · Ease '+ease+'/5 · '+preferred+' preferred</p>';
    }).join('')+'<p class="fine">'+set.filter(s=>s.preference===0).length+' no preference</p></section>';
  }).join('');
  render(heading('Local results')+'<p id="study-total">'+list.length+' paired test'+(list.length===1?'':'s')+' on this device.</p>'+
    (memoryOnly?hint('Results are kept for this session only. Save a copy before closing the tab.'):'')+
    '<div id="saved-results">'+(groups||hint('Complete both rounds and pick a preference to see results here. Practice runs are never included.'))+'</div>'+
    (list.length?hint('Medians include completed tasks only. Ease includes stopped tasks. Counts are sessions, not unique listeners.')+
    '<a class="primary" id="download" download="checkpoint-study.json">Export anonymous results</a>'+
    btn('clear','Clear local results','quiet')+'<div id="confirmation"></div>':btn('home','Start a comparison','primary','arrow')));
  if(list.length){
    downloadLink=URL.createObjectURL(new Blob([JSON.stringify({format:'checkpoint-study.v1',pairs:list},null,2)],{type:'application/json'}));
    $('download').href=downloadLink;
  }
}
function handle(id){
  if(id==='home'||id==='discard'||id==='done'){if($('leave').open)$('leave').close();home();return;}
  if(id==='cancel'){$('leave').close();return;}
  if(id==='start'){study();return;}
  if(id==='replay'){playExcerpt(32);return;}
  if(id==='explore'){activity=null;newRound($('entry-choice').value,$('mode-choice').value);return;}
  if(id==='exit'){if(activity)$('leave').showModal();else home();return;}
  if(id==='results'){results();return;}
  if(id==='clear'){$('confirmation').innerHTML=btn('confirm-clear','Delete these test results','danger')+btn('results','Keep results','line');return;}
  if(id==='confirm-clear'){store([]);results();return;}
  if(id.startsWith('ease-')){rate(Number(id.at(-1)));return;}
  if(id.startsWith('prefer-')){comparison(Number(id.at(-1)));return;}
  if(id==='continue'){newRound(...activity.sequence[1]);return;}
  const a=active;
  if(!a)return;
  if(id==='repeat'){
    const personal=a.marks,choice=a.choice,applied=a.applied;
    newRound(a.entry,a.mode,true);
    active.marks=personal;active.choice=choice;active.applied=applied;
    return;
  }
  if(id==='restart'){newRound(a.entry,a.mode,a.warm);return;}
  if(id==='give-up'){stopAudio();finish(false);return;}
  count(id,['allow','deny'].includes(id)?'permission':
    ['share-track','share-other','share-list','copy','account','switch','play-current','creator-link','extension'].includes(id)?'service':'app');
  const n=a.index;
  if(id.startsWith('cue-')){
    const cue=resolve().hit.points[Number(id.slice(4))];
    if(!cue)return;
    if(n===0)playExcerpt(cue.time);
    if(cue.time===32&&n===0){finish(true);return;}
    a.errors++;a.wrong++;$('feedback').textContent=(cue.label||'My checkpoint')+' at '+format(cue.time,false)+'. Try the requested moment.';
    if(a.mode==='manual'||a.manual?.[n]){a.marks[n]=[];a.feedback=$('feedback').textContent;screen('player')}
    return;
  }
  switch(id){
    case 'share-track':case 'share-list':screen('handoff');break;
    case 'share-other':case 'not-target':
      a.errors++;$('feedback').textContent='Try the requested recording in Night Drive.';break;
    case 'copy':screen('copied');break;
    case 'play-current':screen('playing');break;
    case 'switch':screen(a.effective==='follow'?(a.warm?'player':'permission'):'link');break;
    case 'paste':a.pasted=true;screen('link');break;
    case 'connect':case 'import':screen('login');break;
    case 'library':case 'account':screen('permission');break;
    case 'allow':screen(a.effective==='follow'?'player':'lists');break;
    case 'deny':screen('denied');break;
    case 'use-link':a.effective='paste';screen('source');break;
    case 'select':screen(a.effective==='snapshot'?'confirm':'player');break;
    case 'choose':screen('selectSheet');break;
    case 'skip':a.manual=a.manual||{};a.manual[n]=true;screen('player');break;
    case 'creator-sheet':case 'community-sheet':case 'apply':
      a.applied[n]=true;
      if(id==='community-sheet')a.choice[n]='alternate';
      screen('player');break;
    case 'extension':case 'open':case 'resume':case 'creator-link':case 'confirm-import':screen('player');break;
    case 'mark':a.marks[n]=[{time:a.time,label:''}];a.feedback='';screen('player');break;
    case 'next-song':case 'previous-song':
      stopAudio();a.index+=id==='next-song'?1:-1;a.time=0;a.feedback='';screen('player');break;
  }
}
document.addEventListener('click',event=>{
  const el=event.target.closest('button[data-id]');if(el&&!el.disabled)handle(el.dataset.id);
});
document.addEventListener('input',event=>{
  if(event.target.id==='scrub'&&active){active.time=Number(event.target.value);$('clock').textContent=format(active.time,false)}
});
document.addEventListener('change',event=>{
  if(event.target.id==='scrub'&&active){active.time=Number(event.target.value);count('scrub')}
});
window.addEventListener('pagehide',stopAudio);
home();
})();
