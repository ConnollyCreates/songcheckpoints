// A classic script also runs from the file-based iPhone web view.
(() => {
'use strict';
// Match CheckpointCore's gesture rules, including its two-second Previous grace.
function limit(value, duration) {
  const top = Number.isFinite(duration) && duration > 0 ? duration - .5 : Infinity;
  return Math.round(Math.max(0, Math.min(Number.isFinite(value) ? value : 0, top)) * 100) / 100;
}
const drop = (time, duration, offset = .3) => limit(time - offset, duration);

function format(seconds, tenths = true) {
  const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const t = tenths ? Math.round(s * 10) : Math.floor(s) * 10;
  return Math.floor(t / 600) + ":" + String(Math.floor(t / 10) % 60).padStart(2, "0") +
    (tenths ? "." + t % 10 : "");
}

function normalize(points, duration) {
  if (!Array.isArray(points)) return [];
  const input = points.filter(p => p && Number.isFinite(p.time) && p.time >= 0 &&
    (!duration || p.time < duration)).sort((a,b) => a.time - b.time);
  const result = [];
  for (const point of input) {
    if (result.length && point.time - result[result.length - 1].time < .05) continue;
    result.push({ time: point.time, label: String(point.label || "").trim().slice(0, 70) });
  }
  return result;
}

function next(time, points, duration, interval = 15) {
  if (!points.length) return duration && time + interval > duration - 1 ? "next" : time + interval;
  return points.find(p => p.time > time + .25)?.time ?? "next";
}

function previous(time, points) {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].time <= time - 2) return points[i].time;
  return time < 3 ? "previous" : 0;
}

function cueAt(time, points) {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].time <= time + .02) return i;
  return -1;
}

function route(target, index, count, repeat) {
  if (typeof target === "number") return { index, time: target };
  if (repeat) return { index, time: 0 };
  if (target === "previous") return { index: Math.max(0, index - 1), time: 0 };
  return index + 1 < count ? { index: index + 1, time: 0 } : { stop: true };
}

globalThis.CheckpointRules=Object.freeze({limit, drop, format, normalize, next, previous, cueAt, route});
})();
