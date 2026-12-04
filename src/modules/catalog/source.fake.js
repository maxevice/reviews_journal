// Фейковий адаптер зовнішнього джерела (ADR 0011): статичний набір тайтлів і режим збою.
// Інтерфейс адаптера:
//   search(q, type?) → [{ source, external_id, type, name, year, poster_url }]
//   fetchTitle(external_id) → { source, external_id, type, name, year, poster_url, description, genres } | null
// Режими: "ok"; "unavailable" — джерело не відповідає (503); "invalid" — некоректна відповідь (502);
// "hang" — відповідь не приходить ніколи (перевірка таймауту).
import { BadGatewayError, ServiceUnavailableError } from "../shared/index.js";

export const FAKE_SOURCE = "static";

export const FAKE_SOURCE_TITLES = [
  {
    external_id: "film-dune-2021",
    type: "film",
    name: "Dune",
    year: 2021,
    poster_url: "https://posters.example/dune-2021.jpg",
    description:
      "A noble family becomes embroiled in a war for a desert planet.",
    genres: ["Science Fiction", "Adventure"],
  },
  {
    external_id: "film-arrival-2016",
    type: "film",
    name: "Arrival",
    year: 2016,
    poster_url: "https://posters.example/arrival-2016.jpg",
    description:
      "A linguist works with the military to communicate with aliens.",
    genres: ["Science Fiction", "Drama"],
  },
  {
    external_id: "series-dark-2017",
    type: "series",
    name: "Dark",
    year: 2017,
    poster_url: "https://posters.example/dark-2017.jpg",
    description: "A missing child sets four families on a hunt across time.",
    genres: ["Mystery", "Science Fiction"],
  },
  {
    external_id: "game-hades-2020",
    type: "game",
    name: "Hades",
    year: 2020,
    poster_url: "https://posters.example/hades-2020.jpg",
    description: "A son of Hades battles his way out of the Underworld.",
    genres: ["Roguelike", "Action"],
  },
  {
    external_id: "film-dune-1984",
    type: "film",
    name: "Dune",
    year: 1984,
    poster_url: null,
    description: "The first screen adaptation of the novel.",
    genres: ["Science Fiction"],
  },
  {
    external_id: "series-severance-2022",
    type: "series",
    name: "Severance",
    year: 2022,
    poster_url: "https://posters.example/severance-2022.jpg",
    description: "Office workers have their work and personal memories split.",
    genres: ["Thriller", "Drama"],
  },
  {
    external_id: "game-outer-wilds-2019",
    type: "game",
    name: "Outer Wilds",
    year: 2019,
    poster_url: "https://posters.example/outer-wilds-2019.jpg",
    description: "Explore a solar system trapped in a time loop.",
    genres: ["Adventure", "Puzzle"],
  },
  {
    external_id: "game-celeste-2018",
    type: "game",
    name: "celeste",
    year: 2018,
    poster_url: null,
    description: "Climb a mountain and face your inner demons.",
    genres: ["Platformer"],
  },
];

export function createFakeSource({ titles = FAKE_SOURCE_TITLES } = {}) {
  let mode = "ok";
  let remaining = Infinity; // скільки ще звернень у поточному режимі
  let calls = 0;
  const entries = titles.map((t) => ({ source: FAKE_SOURCE, ...t }));

  /** Звернення до джерела: рахує його й застосовує поточний режим. */
  async function respond(fn) {
    calls += 1;
    const current = mode;
    remaining -= 1;
    if (remaining <= 0) {
      mode = "ok";
      remaining = Infinity;
    }
    if (current === "unavailable") throw new ServiceUnavailableError();
    if (current === "invalid") throw new BadGatewayError();
    if (current === "hang") return new Promise(() => {});
    return fn();
  }

  return {
    name: FAKE_SOURCE,
    /**
     * Режим для тестів: "ok" | "unavailable" | "invalid" | "hang".
     * `times` — скільки звернень у цьому режимі, далі знову "ok".
     */
    setMode(next, { times = Infinity } = {}) {
      mode = next;
      remaining = times;
    },
    /** Кількість звернень до джерела. */
    get calls() {
      return calls;
    },
    search(q, type) {
      return respond(() => {
        const needle = q.toLowerCase();
        return entries
          .filter((e) => e.name.toLowerCase().includes(needle))
          .filter((e) => !type || e.type === type)
          .map(({ source, external_id, type, name, year, poster_url }) => ({
            source,
            external_id,
            type,
            name,
            year,
            poster_url,
          }));
      });
    },
    fetchTitle(externalId) {
      return respond(() => {
        const found = entries.find((e) => e.external_id === externalId);
        return found ? structuredClone(found) : null;
      });
    },
  };
}
