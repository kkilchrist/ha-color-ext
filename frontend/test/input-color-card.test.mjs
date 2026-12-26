// Tests the card's logic in Node. Lit's Node build supplies the DOM stand-ins,
// so elements are created but never rendered to a page.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { beforeEach, test } from "node:test";

import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import { rollup } from "rollup";

const file = (path) => fileURLToPath(new URL(path, import.meta.url));

globalThis.window = globalThis;
const bundle = await rollup({
  input: file("../src/input-color-card.ts"),
  plugins: [
    resolve({ exportConditions: ["node"] }),
    typescript({ tsconfig: file("../tsconfig.json"), sourceMap: false }),
  ],
});
const { output } = await bundle.generate({ format: "es" });
await bundle.close();
const { InputColorCard } = await import(
  `data:text/javascript;base64,${Buffer.from(output[0].code).toString("base64")}`
);

const ENTITY = "color.test";
const hassWith = (state, attributes, callService) => ({
  states: { [ENTITY]: { entity_id: ENTITY, state, attributes } },
  callService,
});
const slide = (card, kelvin) =>
  card._onKelvinInput({ target: { value: String(kelvin) } });
const settle = () => new Promise((done) => setImmediate(done));

/** A card on a 3000 K entity whose saves finish when the test says so. */
function whiteCard() {
  const saves = [];
  const callService = (_domain, _service, data) =>
    new Promise((done, fail) => saves.push({ data, done, fail }));
  const card = new InputColorCard();
  card.setConfig({ type: "custom:input-color-card", entity: ENTITY });
  const show = (kelvin) => {
    card.hass = hassWith(
      "#FFB46B",
      { kind: "white", color_temp_kelvin: kelvin },
      callService
    );
  };
  show(3000);
  return { card, saves, show };
}

beforeEach((t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "error", () => {});
});

test("a stored temperature outside the slider's range is shown as stored", () => {
  const { card, show } = whiteCard();
  for (const kelvin of [1000, 1800, 3000, 20000]) {
    show(kelvin);
    assert.equal(card._currentKelvin(), kelvin);
  }
});

test("the default is used only when no temperature is stored", () => {
  const { card, show } = whiteCard();
  show(null);
  assert.equal(card._currentKelvin(), 4000);
});

test("after a save, later changes to the entity show", async (t) => {
  const { card, saves, show } = whiteCard();
  slide(card, 5000);
  assert.equal(card._currentKelvin(), 5000);
  t.mock.timers.tick(150);
  assert.deepEqual(saves[0].data, { color_temp_kelvin: 5000 });
  show(5000);
  saves[0].done();
  await settle();

  show(2700);
  assert.equal(card._currentKelvin(), 2700);
  card.hass = hassWith("#FF0000", { kind: "chromatic" });
  assert.equal(card._currentKind(), "chromatic");
  assert.equal(card._currentHex(), "#FF0000");
});

test("a finished save doesn't undo a newer edit", async (t) => {
  const { card, saves } = whiteCard();
  slide(card, 5000);
  t.mock.timers.tick(150);
  slide(card, 5500); // Still dragging: not sent yet.
  saves[0].done();
  await settle();
  assert.equal(card._currentKelvin(), 5500);

  t.mock.timers.tick(150); // Sent, but not finished.
  slide(card, 6000);
  t.mock.timers.tick(150);
  saves[1].fail(new Error("too late to matter"));
  await settle();
  assert.equal(card._currentKelvin(), 6000);
  assert.equal(card._error, undefined);
});

test("a failed save shows the stored color and an error until the next edit", async (t) => {
  const { card, saves } = whiteCard();
  slide(card, 5000);
  t.mock.timers.tick(150);
  saves[0].fail({ code: "unauthorized", message: "Unauthorized" });
  await settle();
  assert.equal(card._currentKelvin(), 3000);
  assert.equal(card._error, "Couldn't save the color: Unauthorized");

  slide(card, 5100);
  assert.equal(card._error, undefined);
});

test("switching modes and back returns to the earlier color", async (t) => {
  const { card, saves } = whiteCard();
  const callService = card.hass.callService;
  const save = async (state, attributes) => {
    t.mock.timers.tick(150);
    card.hass = hassWith(state, attributes, callService);
    saves.at(-1).done();
    await settle();
  };
  card._onColorInput({ target: { value: "#ff0000" } });
  await save("#FF0000", { kind: "chromatic" });
  card._onKindChange("white");
  await save("#FFCEA6", { kind: "white", color_temp_kelvin: 4000 });
  slide(card, 5000);
  await save("#FFE4CE", { kind: "white", color_temp_kelvin: 5000 });

  card._onKindChange("chromatic");
  assert.equal(card._currentHex(), "#FF0000");
  await save("#FF0000", { kind: "chromatic" });
  card._onKindChange("white");
  assert.equal(card._currentKelvin(), 5000);
});
