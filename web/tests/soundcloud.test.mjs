import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../site/rules.js';
import '../site/sc-track.js';

const { trackLink, embedId, fromWidget, loadMarks, plan, SeekCursor }=globalThis.CheckpointCloud;
const track='https://soundcloud.com/checkpoints-test/my-track';
const song={id:123456,title:'Example',permalink_url:track,duration:125000,user:{username:'User'}};
test('public share links are normalized and tracking and playlist parameters removed',()=>{
  for(const url of [track,'http://m.soundcloud.com/checkpoints-test/my-track/?si=test&utm_medium=text',
    'Listen to a track on #SoundCloud\n'+track+'?in=name/sets/mix#t=0:40','www.soundcloud.com/checkpoints-test/my-track',
    'https://soundcloud.com/checkpoints-test/my-track.'])assert.equal(trackLink(url),track);
  assert.equal(trackLink('https://on.soundcloud.com/a_b12345?si=anything'),'https://on.soundcloud.com/a_b12345');
  assert.equal(trackLink('https://soundcloud.app.goo.gl/abcdef'), 'https://soundcloud.app.goo.gl/abcdef');
});
test('reject non-tracks, private tokens, unexpected destinations and ambiguous pasted text',()=>{
  for(const value of ['',null,'https://soundcloud.com/artist','https://soundcloud.com/a/sets/album',
    'https://soundcloud.com/user/sets','https://soundcloud.com/discover/music',
    'https://soundcloud.com/artist/song/s-abcdef','https://soundcloud.com/user/t?secret_token=s-xxx',
    'https://soundcloud.com.evil.com/a/b','https://not-soundcloud.com/a/b','https://other.test/?url='+track,
    'https://a@www.soundcloud.com/a/b','http://soundcloud.com:8080/a/b','javascript:alert(1)',
    'https://soundcloud.com/a/%2f','https://soundcloud.com/a/../b/c',track+' '+track,
    'https://w.soundcloud.com/player/?url='+track,'https://on.soundcloud.com/a/b'])
    assert.equal(trackLink(value),null,value);
});
test('use only a numeric track ID from a genuine SoundCloud oEmbed frame',()=>{
  const frame=(host,key)=>({html:'<iframe src="https://'+host+'/player/?visual=true&amp;url='+encodeURIComponent(key)+'&amp;show_artwork=true"></iframe>'});
  assert.equal(embedId(frame('w.soundcloud.com','https://api.soundcloud.com/tracks/123456')),'123456');
  assert.equal(embedId({html:'<iframe src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F43&amp;secret_token=s-private"></iframe>'}),null);
  assert.equal(embedId(frame('w.soundcloud.com','https://api.soundcloud.com/playlists/123')),null);
  assert.equal(embedId(frame('server.test','https://api.soundcloud.com/tracks/123')),null);
  assert.equal(embedId(frame('w.soundcloud.com','https://server.test/tracks/123')),null);
  assert.equal(embedId({html:'<script>alert(1)</script>'}),null);
});
test('widget identities are checked again, including restricted or changed tracks',()=>{
  assert.deepEqual(fromWidget(song,125000,'123456'),{id:'123456',title:'Example',artist:'User',link:track,duration:125});
  assert.equal(fromWidget(song,125000,'123457'),null);
  assert.equal(fromWidget({...song,permalink_url:'https://evil.com/user/title'},125000),null);
  assert.equal(fromWidget({...song,policy:'BLOCK'},125000),null);
  assert.equal(fromWidget({...song,streamable:false},125000),null);
  assert.equal(fromWidget(song,30000).duration,30);
  assert.equal(fromWidget({...song,duration:0},0),null);
});
test('checkpoints for a single track never go to a different recording',()=>{
  const marks=loadMarks([{time:22},{time:5.3,label:' First '},{time:5.31},{time:90}],80);
  assert.deepEqual(marks,[{time:5.3,label:'First'},{time:22,label:''}]);
  assert.equal(plan('next',0,marks,80),5.3);
  assert.equal(plan('next',5.3,marks,80),22);
  assert.equal(plan('next',22,marks,80),0);
  assert.equal(plan('previous',22.4,marks,80),5.3);
  assert.equal(plan('previous',24.1,marks,80),22);
  assert.equal(plan('previous',1,marks,80),0);
  assert.equal(plan('next',1,[],90),16);
});
test('rapid remote commands count from the pending destination, not stale progress',()=>{
  const cursor=new SeekCursor(90), marks=[{time:5},{time:22},{time:60}];
  cursor.observe(1500,0);
  cursor.request(plan('next',cursor.value,marks,90),100);
  cursor.request(plan('next',cursor.value,marks,90),115);
  cursor.observe(5000,120);
  cursor.observe(1700,180);
  assert.equal(cursor.value,22);
  cursor.observe(22008,250);
  assert.equal(cursor.value,22.008);
  assert.equal(cursor.pending,null);
  cursor.request(60,260);
  cursor.observe(23000,6000);
  assert.equal(cursor.value,23);
  assert.equal(cursor.pending,null);
  assert.equal(cursor.missed,true);
});
test('a paused or unconfirmed seek reports failure instead of inventing progress',()=>{
  const c=new SeekCursor(19);
  c.observe(2100,0);
  c.request(12,100);
  c.observe(NaN,200);
  assert.equal(c.value,12);
  c.expire(5500);
  assert.equal(c.missed,true);
  assert.equal(c.value,2.1);
  c.request(9,6000);c.observe(9000,6200);
  assert.equal(c.missed,false);
});
