// Controle van de waarden in script.js tegen peil/waarden.json, de kopie van de waarden uit Peil (het parameterregister van Communities Abroad).
// Draaien: node tests/peil.test.mjs (geen netwerk, geen afhankelijkheden). Faalt bij elke afwijking.
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const lees = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");
const WAARDEN = JSON.parse(lees("peil", "waarden.json"));
const PIN = JSON.parse(lees("peil", "engine-hash.json"));
const fouten = [];
const fout = (m) => fouten.push(m);
const gelijk = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const nl = (n) => String(n).replace(".", ",");

// script.js is JSX; de waardenblokken staan tussen markeringen en worden los geladen.
const code = lees("script.js");
const a = code.indexOf("// ===== Waarden uit Peil"), z = code.indexOf("// ===== Einde U-waarden uit Peil =====");
if (a < 0 || z < a) { console.log("FOUT script.js mist de waardenblokken (// ===== Waarden uit Peil ... // ===== Einde U-waarden uit Peil =====)."); process.exit(1); }
const ctx = { Intl, Math, Number, Object, console };
vm.createContext(ctx);
vm.runInContext(code.slice(a, z) + "\n;this.__W = { PEIL_WAARDEN_STAND, PRIJS_INFO, PRICE_DEFAULTS_USER, KWH_CONVERSION, PRIJS_UITLEG, APPARATEN_UITLEG, DEFAULT_APPLIANCES, U_PRESETS, U_UITLEG };", ctx);
const W = ctx.__W;
const perId = new Map((WAARDEN.parameters || []).map((p) => [p.id, p]));
const param = (id) => { const p = perId.get(id); if (!p) fout(`${id} staat niet in peil/waarden.json.`); return p || {}; };

if (!/^\d{4}-\d{2}-\d{2}$/.test(WAARDEN.stand)) fout(`stand in peil/waarden.json (${WAARDEN.stand}) is geen datum als JJJJ-MM-DD.`);
if (W.PEIL_WAARDEN_STAND !== WAARDEN.stand) fout(`PEIL_WAARDEN_STAND in script.js is ${W.PEIL_WAARDEN_STAND}, peil/waarden.json heeft ${WAARDEN.stand}.`);

// Elektriciteitsprijs (TRVE)
{
  const p = param("p.fr.energie.prijs_elektriciteit_trve"), ab = p.abonnement_per_jaar_ttc || {};
  if (W.PRIJS_INFO.elec.waarde !== p.waarde) fout(`Elektriciteitsprijs in PRIJS_INFO: ${W.PRIJS_INFO.elec.waarde}, Peil ${p.waarde}.`);
  if (W.PRICE_DEFAULTS_USER.elec !== p.waarde) fout(`PRICE_DEFAULTS_USER.elec: ${W.PRICE_DEFAULTS_USER.elec}, Peil ${p.waarde}.`);
  if (W.PRIJS_INFO.elec.status !== "vastgesteld") fout("Elektriciteitsprijs moet als vastgesteld zijn gemarkeerd.");
  const t = W.PRIJS_INFO.elec.toelichting;
  if (!t.includes(nl(ab["3_kva"])) || !t.includes(nl(ab["6_kva"]))) fout("De uitleg bij de elektriciteitsprijs noemt het abonnement niet met de bedragen uit Peil.");
  if (!/komt er los bij/.test(W.PRIJS_UITLEG + t)) fout("De uitleg moet zeggen dat het abonnement er los bij komt.");
  for (const k of Object.keys(W.PRIJS_INFO)) if (W.PRICE_DEFAULTS_USER[k] !== W.PRIJS_INFO[k].waarde) fout(`PRICE_DEFAULTS_USER.${k} wijkt af van PRIJS_INFO.`);
  if (/elec:\s*0\.25\b|0\.194\b/.test(code)) fout("De oude elektriciteitsprijs (0,25 of 0,194) staat nog in script.js.");
}
// Overige prijzen: aannames met bron
{
  const ids = { gas: "p.fr.energie.prijs_gas_prix_repere", fioul: "p.fr.energie.prijs_fioul", pellet: "p.fr.energie.prijs_pellets", wood: "p.fr.energie.prijs_hout", propaan: "p.fr.energie.prijs_propaan", petroleum: "p.fr.energie.prijs_petroleum" };
  for (const [k, id] of Object.entries(ids)) {
    const p = param(id), i = W.PRIJS_INFO[k];
    if (i.peilId !== id) fout(`PRIJS_INFO.${k}.peilId is ${i.peilId}, verwacht ${id}.`);
    if (p.status !== "aanname" || i.status !== "aanname") fout(`${id}: de tool en Peil moeten dit als aanname markeren (tool ${i.status}, Peil ${p.status}).`);
    if (!i.bron) fout(`PRIJS_INFO.${k} heeft geen bron.`);
    if (![nl(i.waarde.toFixed(2)), nl(String(i.waarde))].some((s) => (p.waarde_weergave || "").includes(s))) fout(`${id}: de standaardwaarde ${nl(i.waarde)} staat niet in waarde_weergave van Peil.`);
  }
  if (Math.abs(W.PRIJS_INFO.gas.waarde - 0.14 * W.KWH_CONVERSION.gas) > 1e-9) fout("Gasprijs per m³ is niet 0,14 x de energie-inhoud uit KWH_CONVERSION.");
  if (Math.abs(W.PRIJS_INFO.wood.waarde - 0.05 * W.KWH_CONVERSION.wood) > 1e-9) fout("Houtprijs per stère is niet 0,05 x de energie-inhoud uit KWH_CONVERSION.");
  if (!/aanname/.test(W.PRIJS_UITLEG)) fout("PRIJS_UITLEG zegt niet dat de overige prijzen aannames zijn.");
}
// U-waarden en apparaatverbruik
{
  const u = param("p.fr.energie.u_waarden_isolatieniveau"), w = u.waarde || {}, vals = (o) => Object.values(o);
  if (!gelijk(vals(W.U_PRESETS.wall), w.muur)) fout(`Muur-U-waarden: tool ${JSON.stringify(vals(W.U_PRESETS.wall))}, Peil ${JSON.stringify(w.muur)}.`);
  if (!gelijk(vals(W.U_PRESETS.roof), w.dak)) fout(`Dak-U-waarden: tool ${JSON.stringify(vals(W.U_PRESETS.roof))}, Peil ${JSON.stringify(w.dak)}.`);
  if (!gelijk(vals(W.U_PRESETS.floor), w.vloer)) fout(`Vloer-U-waarden: tool ${JSON.stringify(vals(W.U_PRESETS.floor))}, Peil ${JSON.stringify(w.vloer)}.`);
  if (!gelijk(vals(W.U_PRESETS.win), (u.waarde_ramen || {}).waarden)) fout("Raamwaarden in de tool wijken af van peil/waarden.json.");
  if (vals(W.U_PRESETS.roof).includes(3) || vals(W.U_PRESETS.win).includes(5.5)) fout("Dak 3,0 en raam 5,5 komen in de methode niet voor en moeten vervallen zijn.");
  if (!/aanname/.test(W.U_UITLEG) || !/1983/.test(W.U_UITLEG)) fout("U_UITLEG zegt niet dat de koppeling aan bouwperiodes een aanname is.");
  const ap = param("p.fr.energie.apparaatverbruik_per_jaar"), aw = ap.waarde || {};
  const kwh = Object.fromEntries(W.DEFAULT_APPLIANCES.map((x) => [x.key, x]));
  const koppel = { fridge: "koel_vriescombinatie", wash: "wasmachine_plus_droger", dish: "vaatwasser", oven: "oven", tv: "televisie", lights: "verlichting" };
  for (const [k, pk] of Object.entries(koppel)) {
    if (kwh[k].kwh !== aw[pk]) fout(`Apparaat ${k}: tool ${kwh[k].kwh} kWh, Peil ${aw[pk]} kWh.`);
    if (kwh[k].status !== "raming") fout(`Apparaat ${k} moet als raming zijn gemarkeerd.`);
  }
  if (kwh.it.status !== "aanname") fout("Apparaat it moet als aanname zijn gemarkeerd.");
  if (ap.status !== "raming") fout("apparaatverbruik_per_jaar moet in Peil raming zijn.");
  if (!/ADEME/.test(W.APPARATEN_UITLEG) || !/kan afwijken/.test(W.APPARATEN_UITLEG)) fout("APPARATEN_UITLEG zegt niet 'gemiddeld volgens ADEME, uw verbruik kan afwijken'.");
}
// Het prijzenblok blijft gelijk aan dat in energieportaal (pin in peil/engine-hash.json)
{
  const begin = code.indexOf("const PEIL_WAARDEN_STAND"), eind = code.indexOf("const APPARATEN_PEIL_ID");
  const blokTekst = code.slice(begin, eind);
  if (crypto.createHash("sha256").update(blokTekst).digest("hex") !== PIN.prijsblok) fout("Het prijzenblok in script.js wijkt af van energieportaal (peil/engine-hash.json). Wijzig de prijzen in alle repo's en werk de hash overal bij.");
  const zus = path.join(root, "..", "energieportaal", "engine", "engine.js");
  if (fs.existsSync(zus)) {
    const z2 = fs.readFileSync(zus, "utf8");
    if (z2.slice(z2.indexOf("const PEIL_WAARDEN_STAND"), z2.indexOf("const APPARATEN_PEIL_ID")) !== blokTekst) fout("Het prijzenblok verschilt van ../energieportaal/engine/engine.js.");
  }
}
if (fouten.length) {
  console.log(`${fouten.length} afwijking(en) tussen de tool en peil/waarden.json:`);
  fouten.forEach((m) => console.log("FOUT " + m));
  process.exit(1);
}
console.log(`Alle Peil-controles geslaagd (stand ${WAARDEN.stand}, ${perId.size} parameters in peil/waarden.json).`);
