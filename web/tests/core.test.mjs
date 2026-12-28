import { test } from "node:test";
import assert from "node:assert/strict";
import { next, previous, limit, format, normalize, drop, cueAt, route } from "../site/core.mjs";
const marks=[16,32,48,64].map((time,i)=>({time,label:"ABCD"[i]}));
test("wheel presses advance to consecutive cues and respect the 0.25 s threshold",()=>{
  assert.equal(next(0,marks,80),16);
  assert.equal(next(15.8,marks,80),32);
  assert.equal(next(16,marks,80),32);
  assert.equal(next(32,marks,80),48);
  assert.equal(next(64,marks,80),"next");
});
test("Previous has a two second grace period, then returns to the most recent cue",()=>{
  assert.equal(previous(32.4,marks),16);
  assert.equal(previous(34,marks),32);
  assert.equal(previous(16.2,marks),0);
  assert.equal(previous(1,marks),"previous");
});
test("invalid, out-of-bounds, and duplicate records cannot break playback",()=>{
  const points=normalize([{time:100},{time:4},{time:NaN},{time:-1},{time:4.01},{time:2},null,'bogus',{time:1.9}],20);
  assert.deepEqual(points.map(p=>p.time),[1.9,2,4]);
  assert.equal(next(2,points,20),4);
  assert.equal(next(6,[],40),21);
  assert.equal(next(26,[],40),"next");
  assert.equal(previous(10,[]),0);
  assert.deepEqual(normalize({},40),[]);
});
test("cues cannot be dropped outside a recording",()=>{
  assert.equal(drop(12.64,80),12.34);
  assert.equal(drop(0.1,80),0);
  assert.equal(drop(120,80),79.5);
  assert.equal(limit(Infinity,80),0);
  assert.equal(limit(0.5,0.2),0);
  assert.equal(format(59.99),"1:00.0");
  assert.equal(format(62.72,false),"1:02");
});
test("end and start behavior depend on repeat and the selected file",()=>{
  assert.deepEqual(route("next",0,1,true),{index:0,time:0});
  assert.deepEqual(route("next",0,1,false),{stop:true});
  assert.deepEqual(route("next",0,2,false),{index:1,time:0});
  assert.deepEqual(route("previous",0,1,false),{index:0,time:0});
  assert.deepEqual(route("previous",2,4,false),{index:1,time:0});
  assert.deepEqual(route(16,1,3,true),{index:1,time:16});
  assert.equal(cueAt(15,marks),-1);
  assert.equal(cueAt(32.02,marks),1);
});
