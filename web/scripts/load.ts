import { readFileSync } from "node:fs";
import { Intel } from "../src/engine/model.ts";
import { Planner } from "../src/engine/planner.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
export const outcomes = read("../public/data/outcomes.json");
export const check = read("../engine-check.json");
export const intel = new Intel(read("../public/data/model.json"), read("../public/data/meta.json"));
export const planner = new Planner(intel, read("../public/data/creators.json"));
