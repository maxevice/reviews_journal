// Версія Node в образі збігається з `.node-version` (ADR 0024; standards/checks.md, № 8).

// `FROM node:<версія>-slim` — базовий образ за ADR 0024; `AS <назва>` дозволено.
const FROM_NODE = /^FROM\s+node:(\S+?)-slim(?:\s+AS\s+\S+)?\s*$/im;

/**
 * Порівнює версію Node з Dockerfile з `.node-version`.
 * @param {string} dockerfile текст Dockerfile
 * @param {string} nodeVersion текст `.node-version`
 * @returns {string | null} опис розбіжності або `null`, якщо збігаються
 */
export function nodeVersionMismatch(dockerfile, nodeVersion) {
  const expected = nodeVersion.trim().replace(/^v/, "");
  const match = FROM_NODE.exec(dockerfile);
  if (!match) {
    return `Dockerfile: немає рядка "FROM node:<версія>-slim" (ADR 0024)`;
  }
  if (match[1] !== expected) {
    return `Dockerfile: node:${match[1]}-slim, а .node-version — ${expected}; версії мають збігатися (ADR 0024)`;
  }
  return null;
}
