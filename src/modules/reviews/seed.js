// Початкові рев'ю етапу A: опубліковані з аспектами й чернетки.
// Дані йдуть у сервіс в обхід маршрутів, тому оцінки тут на шкалі зберігання 2–20 (ADR 0010):
// 18 = 9, 17 = 8,5 тощо.
// Автор — ім'я з SEED_USERS, тайтл — зовнішній id з SEED_TITLES.
export const SEED_REVIEWS = [
  {
    author: "alice",
    external_id: "film-dune-2021",
    publish: true,
    body: {
      score: 18,
      text: "Huge, patient and loud in the best way.",
      aspects: [
        { aspect: "plot", score: 17, comment: "Only half of the book." },
        { aspect: "visuals", score: 20, comment: "Every frame is a painting." },
        { aspect: "sound", score: 19, comment: null },
        { aspect: "pacing", score: 14, comment: null },
      ],
    },
    patch: { rewatch: true, rewatch_comment: "Even better on IMAX." },
  },
  {
    author: "bob",
    external_id: "film-dune-2021",
    publish: true,
    body: {
      score: 15,
      text: "Beautiful but slow.",
      aspects: [
        { aspect: "plot", score: 14, comment: null },
        { aspect: "visuals", score: 18, comment: null },
        { aspect: "acting", score: 16, comment: "Solid cast." },
      ],
    },
  },
  {
    author: "carol",
    external_id: "film-dune-2021",
    publish: false,
    body: {
      score: 12,
      aspects: [{ aspect: "plot", score: 10, comment: null }],
    },
  },
  {
    author: "alice",
    external_id: "film-arrival-2016",
    publish: true,
    body: {
      score: 17,
      text: null,
      aspects: [
        { aspect: "plot", score: 18, comment: null },
        { aspect: "pacing", score: 13, comment: null },
      ],
    },
  },
  {
    author: "alice",
    external_id: "series-dark-2017",
    publish: true,
    body: {
      score: 19,
      text: "A knot that actually unties.",
      aspects: [
        { aspect: "plot", score: 20, comment: null },
        { aspect: "characters", score: 18, comment: null },
      ],
    },
  },
  {
    author: "alice",
    external_id: "game-hades-2020",
    publish: true,
    body: {
      score: 18,
      text: null,
      aspects: [
        { aspect: "gameplay", score: 20, comment: "One more run." },
        { aspect: "sound", score: 18, comment: null },
      ],
    },
  },
  {
    author: "bob",
    external_id: "game-hades-2020",
    publish: true,
    body: {
      score: 16,
      aspects: [{ aspect: "gameplay", score: 19, comment: null }],
    },
  },
  { author: "bob", external_id: "series-dark-2017", publish: false, body: {} },
];
