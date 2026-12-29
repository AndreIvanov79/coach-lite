import test from "node:test";
import assert from "node:assert/strict";
import { dictate } from "./dictate.ts";
const same = (text: string, want: Partial<ReturnType<typeof dictate>>, southpaw = false) => assert.deepEqual(dictate(text, southpaw), { unknown: [], combos: [], ...want }, text);

test("Russian: settings and combinations in one phrase, with and without punctuation", () => {
  same("6 раундов по 2 минуты, отдых 1 минута. Джеб, кросс, затем джеб, кросс, левый хук", { rounds: 6, work: 120, rest: 60, combos: ["12", "123"] });
  same("шесть раундов по две минуты отдых минута джеб кросс потом левый хук кросс", { rounds: 6, work: 120, rest: 60, combos: ["12", "32"] });
  same("Три раунда по полторы минуты отдых тридцать секунд быстро двойной джеб кросс", { rounds: 3, work: 90, rest: 30, pace: "fast", combos: ["112"] });
  same("джеб кросс в корпус левый хук по печени", { combos: ["1bh"] });
  same("правый апперкот левый боковой правый прямой", { combos: ["632"] });
  same("двойка уклон кросс. джеб нырок правый хук", { combos: ["12s2", "1d4"] });
  same("Джип, крос, левый в корпус, шаг назад", { combos: ["12ho"] });
  same("раз два три потом 1 2 потом 1-2-3-2", { combos: ["123", "12", "1232"] });
});
test("the hand after the punch, overhand, commas between whole combinations", () => {
  same("пять раундов, апперкот справа, хук слева", { rounds: 5, combos: ["63"] });
  same("джеб в корпус и правый через руку", { combos: ["a4"] });
  same("левый хук в корпус, правый хук в корпус", { combos: ["hi"] });
  same("Give me 5 rounds, 2 minutes each, 30 second rest, one two, one two three, slip two three two", { rounds: 5, work: 120, rest: 30, combos: ["12", "123", "s232"] });
});
test("steps and pivots", () => {
  same("джеб, шаг влево, кросс, затем джеб кросс разворот", { combos: ["1l2", "12p"] }); same("шаг вправо левый хук", { combos: ["r3"] }); same("вправо джеб", { combos: ["r1"] });
  same("jab step left cross then left hook pivot", { combos: ["1l2", "3p"] }); same("jeb pas dreapta cros", { combos: ["1r2"] }); same("шаг назад джеб", { combos: ["o1"] });
  same("шаг влево джеб", { combos: ["r1"] }, true);
});
test("English", () => {
  same("4 rounds of 3 minutes, 1 minute rest. Jab, cross, left hook. Then double jab, right hand", { rounds: 4, work: 180, rest: 60, combos: ["123", "112"] });
  same("jab to the body cross next one two three", { combos: ["a2", "123"] });
  same("one to three then slip cross", { combos: ["123", "s2"] });
  same("three rounds of 90 seconds rest 45 seconds slow 123 then lead uppercut rear hook step back", { rounds: 3, work: 90, rest: 50, pace: "slow", combos: ["123", "54o"] });
});
test("Romanian: the hand may come after the punch", () => {
  same("5 runde de 2 minute, pauză 1 minut. Jeb, cros, croșeu stânga, apoi upercut dreapta, eschivă", { rounds: 5, work: 120, rest: 60, combos: ["123", "6s"] });
  same("direct stânga direct dreapta croșeu la corp", { combos: ["12h"] });
});
test("southpaw, long runs, limits, words that are not punches", () => {
  same("джеб кросс правый хук", { combos: ["123"] }, true);
  same("джеб кросс левый хук кросс джеб джеб кросс левый хук кросс", { combos: ["1232", "11232"] });
  same("99 раундов по 20 минут", { rounds: 15, work: 300 });
  const d = dictate("джеб кросс вертушка"); assert.deepEqual(d.combos, ["12"]); assert.deepEqual(d.unknown, ["вертушка"]);
  same("", {});
});
