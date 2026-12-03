import { test, expect } from "bun:test";
import { VERSION } from "../src/version.ts";
import pkg from "../package.json";

test("VERSION matches package.json", () => {
  expect(VERSION).toBe(pkg.version);
});
