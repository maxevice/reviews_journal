// Модуль-зонд (ADR 0027, Т32): підключається до сервера через `--import`, код застосунку
// не змінюється. Керується повідомленнями IPC від скрипта навантаження:
//   start — початок виміру: CPU, затримка циклу подій, RSS з нуля;
//   stop  — кінець виміру: пише показники у файл `PERF_PROBE_OUT` і відповідає `stopped`;
//   exit  — штатне завершення процесу (потрібне, щоб `--cpu-prof` записав профіль).
import { writeFileSync } from "node:fs";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { clearInterval, setInterval } from "node:timers";

const RSS_SAMPLE_MS = 100;
// Затримка циклу подій — `monitorEventLoopDelay` (ADR 0027): таймер кожні 10 мс записує, на
// скільки він запізнився. Якщо цикл заблоковано майже весь вимір (список за аспектом під
// 10 з'єднаннями), таймер може не записати жодного семпла; порожня гістограма повертає 0,
// тож тоді показники — `null` («немає даних»), а не «затримки немає».
const LOOP_RESOLUTION_MS = 10;
const ns = (v) => v / 1e6;

let state = null;

function start() {
  const histogram = monitorEventLoopDelay({ resolution: LOOP_RESOLUTION_MS });
  histogram.enable();
  const rss = process.memoryUsage.rss();
  state = {
    histogram,
    started: performance.now(),
    usage: process.resourceUsage(),
    rssStart: rss,
    rssMax: rss,
    timer: setInterval(() => {
      state.rssMax = Math.max(state.rssMax, process.memoryUsage.rss());
    }, RSS_SAMPLE_MS).unref(),
  };
}

function stop() {
  const { histogram, started, usage, rssStart, timer } = state;
  const usageEnd = process.resourceUsage();
  const durationMs = performance.now() - started;
  histogram.disable();
  const sampled = histogram.count > 0;
  clearInterval(timer);
  const rssEnd = process.memoryUsage.rss();
  const result = {
    durationMs,
    cpu: {
      userMs: (usageEnd.userCPUTime - usage.userCPUTime) / 1000,
      systemMs: (usageEnd.systemCPUTime - usage.systemCPUTime) / 1000,
    },
    eventLoopDelayMs: {
      p50: sampled ? ns(histogram.percentile(50)) : null,
      p99: sampled ? ns(histogram.percentile(99)) : null,
      max: sampled ? ns(histogram.max) : null,
      samples: histogram.count,
    },
    rssBytes: {
      start: rssStart,
      end: rssEnd,
      max: Math.max(state.rssMax, rssEnd),
    },
  };
  state = null;
  writeFileSync(process.env.PERF_PROBE_OUT, JSON.stringify(result));
}

if (process.send) {
  process.on("message", (message) => {
    if (message === "start") start();
    if (message === "stop") {
      stop();
      process.send("stopped");
    }
    if (message === "exit") process.exit(0);
  });
  // Канал IPC сам не тримає процес живим: живе сервер, а не зонд.
  process.channel?.unref();
}
