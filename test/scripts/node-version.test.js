// Збірка звіряє версію Node у Dockerfile з .node-version (ADR 0024; standards/checks.md, № 8).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, test } from "node:test";
import { nodeVersionMismatch } from "../../scripts/node-version.js";

const root = new URL("../../", import.meta.url);

describe("версія Node в образі", () => {
  test("ADR 0024: Dockerfile і .node-version у репозиторії збігаються", async () => {
    const dockerfile = await readFile(new URL("Dockerfile", root), "utf8");
    const nodeVersion = await readFile(new URL(".node-version", root), "utf8");
    assert.equal(nodeVersionMismatch(dockerfile, nodeVersion), null);
  });

  test("ADR 0024: однакова версія — збіг; пробіли, перенос рядка й префікс v у .node-version не заважають", () => {
    const dockerfile = "# образ\nFROM node:26.13.1-slim\nWORKDIR /app\n";
    for (const nodeVersion of ["26.13.1", "26.13.1\n", "v26.13.1\r\n"]) {
      assert.equal(nodeVersionMismatch(dockerfile, nodeVersion), null);
    }
    assert.equal(
      nodeVersionMismatch("FROM node:26.13.1-slim AS app\n", "26.13.1"),
      null,
    );
  });

  test("ADR 0024: інша версія в Dockerfile — збірка падає з обома версіями в повідомленні", () => {
    assert.equal(
      nodeVersionMismatch("FROM node:26.13.0-slim\n", "26.13.1\n"),
      "Dockerfile: node:26.13.0-slim, а .node-version — 26.13.1; версії мають збігатися (ADR 0024)",
    );
    assert.match(
      nodeVersionMismatch("FROM node:26-slim\n", "26.13.1"),
      /node:26-slim/,
    );
  });

  test("ADR 0024: немає FROM node:<версія>-slim — збірка падає", () => {
    for (const dockerfile of ["FROM node:26.13.1\n", "FROM debian:12\n", ""]) {
      assert.match(
        nodeVersionMismatch(dockerfile, "26.13.1"),
        /немає рядка "FROM node:<версія>-slim"/,
      );
    }
  });
});
