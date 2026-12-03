/**
 * ROI calculator for chapter 01 of the guide.
 *   npm run roi -- --hours 3.5 --runs 2 --rate 25
 *   hours saved per week = hours per manual run x manual runs per week
 */
import { parseArgs } from "node:util";

export interface Roi {
  hoursPerWeek: number;
  hoursPerYear: number;
  /** Working weeks that make up one person-year of 40 h/week. */
  personWeeksPerYear: number;
  moneyPerYear?: number;
  paybackWeeks?: number;
}

export function roi(hoursPerRun: number, runsPerWeek: number, hourlyRate?: number, buildHours = 40, weeksPerYear = 46): Roi {
  const hoursPerWeek = hoursPerRun * runsPerWeek;
  const hoursPerYear = hoursPerWeek * weeksPerYear;
  const out: Roi = { hoursPerWeek, hoursPerYear, personWeeksPerYear: hoursPerYear / 40 };
  if (hourlyRate !== undefined) {
    out.moneyPerYear = hoursPerYear * hourlyRate;
    out.paybackWeeks = hoursPerWeek > 0 ? buildHours / hoursPerWeek : Infinity;
  }
  return out;
}

if (process.argv[1]?.endsWith("roi.ts")) {
  const { values } = parseArgs({
    options: { hours: { type: "string", default: "3.5" }, runs: { type: "string", default: "2" }, rate: { type: "string" }, build: { type: "string", default: "40" } },
  });
  const rate = values.rate ? Number(values.rate) : undefined;
  const r = roi(Number(values.hours), Number(values.runs), rate, Number(values.build));
  console.log(`Manual regression: ${values.hours} h per run x ${values.runs} run(s) per week`);
  console.log(`  hours given back per week : ${r.hoursPerWeek.toFixed(1)}`);
  console.log(`  hours given back per year : ${r.hoursPerYear.toFixed(0)} (~${r.personWeeksPerYear.toFixed(1)} person-weeks)`);
  if (r.moneyPerYear !== undefined) {
    console.log(`  value per year at ${rate}/h  : ${r.moneyPerYear.toFixed(0)}`);
    console.log(`  payback of ${values.build} build hours: ${r.paybackWeeks!.toFixed(1)} weeks`);
  }
}
