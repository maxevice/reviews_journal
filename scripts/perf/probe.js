// Модуль-зонд (ADR 0027, Т32): підключається до сервера через `--import`, код застосунку
// не змінюється. Керується повідомленнями IPC від скрипта навантаження:
//   start — початок виміру: CPU, затримка циклу подій, RSS з нуля;
//   stop  — кінець виміру: пише показники у файл `PERF_PROBE_OUT` і відповідає `stopped`;
//   exit  — штатне завершення процесу (потрібне, щоб `--cpu-prof` записав профіль).
import { writeFileSync } from "node:fs";
import { createHistogram, performance } from "node:perf_hooks";
import { clearInterval, setInterval } from "node:timers";

const RSS_SAMPLE_MS = 100;
// Затримка циклу подій: таймер кожні 10 мс записує, на скільки він запізнився. Те саме робить
// `monitorEventLoopDelay`, але той не має способу записати незавершений проміжок: якщо цикл
// заблоковано весь вимір (список за аспектом під 10 з'єднаннями), його гістограма порожня й
// дає 0. Тут у кінці виміру записується й проміжок від останнього спрацювання таймера.
const LOOP_SAMPLE_MS = 10;
const ns = (v) => v / 1e6;

let state = null;

function start() {
  const histogram = createHistogram();
  const rss = process.memoryUsage.rss();
  let last = performance.now();
  const record = (delayMs) =>
    histogram.record(Math.max(1, Math.round(delayMs * 1e6)));
  state = {
    histogram,
    finish() {
      record(performance.now() - last);
      clearInterval(this.loopTimer);
    },
    loopTimer: setInterval(() => {
      const now = performance.now();
      record(now - last - LOOP_SAMPLE_MS);
      last = now;
    }, LOOP_SAMPLE_MS).unref(),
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
  state.finish();
  clearInterval(timer);
  const rssEnd = process.memoryUsage.rss();
  const result = {
    durationMs,
    cpu: {
      userMs: (usageEnd.userCPUTime - usage.userCPUTime) / 1000,
      systemMs: (usageEnd.systemCPUTime - usage.systemCPUTime) / 1000,
    },
    eventLoopDelayMs: {
      p50: ns(histogram.percentile(50)),
      p99: ns(histogram.percentile(99)),
      max: ns(histogram.max),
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
