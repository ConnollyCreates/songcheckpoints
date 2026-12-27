import test from "node:test"
import assert from "node:assert/strict"
import * as logic from '../friends/model.js'
import {durationText,parseClock,pick,place,readInvite,shareCode,visible,calendar,canApply,byTime} from "../friends/model.js"
const cues=[{time:8,label:'Hats'},{time:16,label:'Drop'}]
const n={id:'night',title:'Night Drive',artist:'Original',duration:84}
test('swipe changes track only for a quick horizontal gesture over the cover',()=>{
 assert.equal(logic.swipeDirection(-67,11,380),1)
 assert.equal(logic.swipeDirection(72,-8,320),-1)
 for(const [x,y,t] of [[51,3,130],[88,76,200],[90,0,1000]])assert.equal(logic.swipeDirection(x,y,t),0)
})
test('letter index points to the first unpinned matching song in a sorted library',()=>{
 const byArtist=[{id:'p',artist:'Zed'},{id:'1',artist:'13'},{id:'2',artist:'Éna'},{id:'3',artist:'Eva'},{id:'4',artist:'Zed'}]
 assert.deepEqual(logic.letterIndex(byArtist,'artist',['p']),[['#',1],['E',2],['Z',4]])
 assert.deepEqual(logic.letterIndex(byArtist,'recent',[]),[])
})
const guide={id:'manual:86555daf-9786-4ffc-a183-0ec5fe2898cb',sheet:true,title:'Test mix',artist:'Someone',duration:120}
test('multi-file guide suggestions never auto-match ambiguous titles or ignore version and duration',()=>{
 const song={id:'salami:9:1',title:'Home',artist:'Éva',duration:120,points:[{time:12,label:'Verse'}]}
 const remix={...song,id:'salami:10:1',title:'Home (Remix)'}
 const other={...song,id:'salami:1:1',artist:'Other'}
 const files=['01 - Eva - Home','Home','Eva - Home (Live)','Home (Remix)','Home'].map((title,i)=>({id:String(i),title,duration:i===4?131:120,local:true}))
 const results=logic.suggestFiles(files,[song,remix,other])
 assert.deepEqual(results.map(x=>[x.file.id,x.guide.id]),[['0',song.id],['3',remix.id]])
 assert.equal(files[0].cues,undefined)
 assert.deepEqual(logic.suggestFiles([files[4]],[song]),[])
 assert.deepEqual(logic.suggestFiles([files[0]],[song],{0:[{time:12,label:'Mine'}]}),[])
})
test('friend tests use explicit limits and export only reviewed answers',()=>{
 const opt=logic.trialOptions('#try=2-year')
 assert.deepEqual(opt,{limit:2,price:'year'})
 assert.equal(logic.trialOptions('#try=99-year'),null)
 assert.deepEqual(logic.trialOptions('#try=0-once'),{limit:0,price:'once'})
 const report=logic.trialReport({answers:{spotify:'both',music:'unexpected secret',steering:'track',title:'private music',install:'ok'},...opt,files:['audio.mp3'],recent:['A song']})
 assert.match(report,/Spotify.*0:45/);assert.match(report,/9.99/);assert.match(report,/track/i)
 assert.doesNotMatch(report,/secret|private|audio\.mp3|A song/i)
})
test('guide share omits personal data, requires a review, and refuses unsafe links and mismatched editions',()=>{
 const point={time:15.4,label:'Sing',personal:true}
 const shared=logic.bundleGuide({...guide,secret:'do not leak'},[point])
 assert.deepEqual(logic.parseGuide(shared),{...guide,cues:[{time:15.4,label:'Sing',shared:true}]})
 assert.throws(()=>logic.parseGuide('???'))
 assert.throws(()=>logic.bundleGuide({...guide,id:'file:'+'1'.repeat(64)},[point]))
 assert.throws(()=>logic.bundleGuide(guide,[{time:177,label:'off end'}]))
 assert.throws(()=>logic.bundleGuide({...guide,title:''},[point]))
 assert.equal(logic.sameSheet(guide,{...guide,duration:121}),false)
 assert.equal(logic.sameSheet(guide,{...guide,id:'salami:564:1'}),false)
 assert.equal(logic.sameSheet(guide,{...guide,title:'Live version'}),false)
 assert.equal(logic.sameSheet(guide,{...guide}),true)
})
test('restore validates an entire pack before applying any entries',()=>{
 const bundle=logic.readPack({format:'marks2',tracks:[{id:'night',duration:84,points:cues}],guides:[{...guide,points:cues}]})
 assert.equal(bundle.guides[0].id,guide.id)
 assert.equal(bundle.tracks[0].points[0].label,'Hats')
 assert.throws(()=>logic.readPack({format:'marks2',tracks:[],guides:[{...guide,points:[{time:-5,label:'bad'}]}]}))
 assert.throws(()=>logic.readPack({format:'marks2',tracks:[{...n,points:[{time:50,label:'good'},{time:33,label:'bad'}]}]}))
 assert.throws(()=>logic.readPack({format:'marks2',tracks:[],guides:[{...guide,id:'__proto__',points:[]}]}))
 assert.ok(logic.readPack({format:'marks1',tracks:[{...n,points:cues}]}))
})
test('guide timer ignores throttled ticks, stops at track end and never moves backwards on a clock correction',()=>{
 assert.equal(logic.estimatedTime({time:42,anchor:6000},16000,84),52)
 assert.equal(logic.estimatedTime({time:42,anchor:6000},5000,84),42)
 assert.equal(logic.estimatedTime({time:42,anchor:null},510000,84),42)
 assert.equal(logic.estimatedTime({time:42,anchor:0},999999,84),84)
})
test('run a single named Shortcut with only the chosen number of seconds',()=>{
 assert.equal(logic.seekURL(45),'shortcuts://run-shortcut?name=CheckpointSeek&input=text&text=45')
 assert.equal(logic.seekURL(75.8),'shortcuts://run-shortcut?name=CheckpointSeek&input=text&text=76')
 assert.equal(logic.seekURL(0),'shortcuts://run-shortcut?name=CheckpointSeek&input=text&text=0')
 for(const t of ['a',-1,NaN,'90&x=3',Infinity,86400])assert.throws(()=>logic.seekURL(t))
})
test('a quick double press moves on and previous restarts before the two second grace',()=>{
 assert.equal(pick(7.85,cues,1,84),16); assert.equal(pick(17.8,cues,-1,84),8); assert.equal(pick(19,cues,-1,84),16)
 assert.equal(pick(70,cues,1,84),null)
})
test('parse minute or hour input and reject off-clock values',()=>{
 assert.equal(parseClock('1:10.5'),70.5);assert.equal(parseClock('1:20:23'),4823);assert.equal(parseClock('0:64'),null);assert.equal(parseClock(''),null);assert.equal(parseClock('-4'),null)
 assert.equal(durationText(65.2), '1:05')
})
test('limits are per recording, suggestions are free, no loss when going over',()=>{
 const d=place(cues,20,84,1);assert.equal(d.points.length,3);assert.equal(d.points[2].time,19.7)
 assert.equal(place(d.points,30,84,1).status,'limit')
 assert.equal(place(d.points,20,84,1).status,'duplicate')
 assert.equal(place(d.points,30,84,2).points.length,4)
 assert.equal(place(d.points,30,84,0).status,'saved')
 assert.equal(cues.length,2)
})
test('URL contains only the public track key, duration and labels. No titles or paths.',()=>{
 const points=[{time:8,label:'été 🎸',personal:true,url:'private'}]
 const code=shareCode(n,points);const out=readInvite(code)
 assert.deepEqual(out,{id:'night',duration:84,points:[{time:8,label:'été 🎸'}]})
 assert.ok(canApply(n,out));assert.ok(!canApply({...n,id:'coast'},out));assert.ok(!canApply({...n,duration:87},out))
 assert.throws(()=>readInvite('not-base64!'));assert.throws(()=>shareCode(n,[{time:90,label:'bad'}]))
 assert.throws(()=>shareCode({...n,id:'https://example.com'},points))
})
test('filter, sort, pin and search accents even in large libraries',()=>{
 const t=Array.from({length:4000},(_,i)=>({id:String(i),title:'Tune '+(4000-i),artist:'Café',duration:60}))
 t.push(n)
 assert.equal(visible(t,{query:'cafe'}).length,4000)
 assert.equal(visible(t,{sort:'name',pinned:['7']})[0].id,'7')
 assert.equal(visible(t,{filter:'pinned',pinned:['7']}).length,1)
 assert.equal(visible(t,{filter:'marked',points:{night:cues}})[0].id,'night')
 assert.equal(byTime(cues,13).label,'Hats')
})
test('calendar is opt-in, single shot, no private listening history or remote attendee',()=>{
 const s=calendar(new Date('2027-01-02T10:15:00Z'),'https://check.test/')
 assert.match(s,/DTSTART:20270102T101500Z/);assert.match(s,/BEGIN:VALARM/);assert.doesNotMatch(s,/ATTENDEE|RRULE|Night Drive/)
})
