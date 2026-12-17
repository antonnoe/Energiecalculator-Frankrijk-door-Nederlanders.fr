const { useState, useMemo, useRef } = React;

// --- Data & Constants (as before) ---
const ZONES = [ { id: 'med', name: 'Méditerranée (zacht)', hdd: 1400, pool_temp: 22 }, { id: 'ouest', name: 'Zuid‑West / Atlantisch', hdd: 1900, pool_temp: 20 }, { id: 'paris', name: 'Noord / Parijs (Île-de-France)', hdd: 2200, pool_temp: 19 }, { id: 'centre', name: 'Centraal / Bourgogne', hdd: 2500, pool_temp: 19 }, { id: 'est', name: 'Oost / Elzas‑Lotharingen', hdd: 2800, pool_temp: 18 }, { id: 'mont', name: 'Bergen (koel)', hdd: 3400, pool_temp: 17 }, ];
const PV_YIELD = { med: 1450, ouest: 1250, paris: 1150, centre: 1200, est: 1150, mont: 1100 };
// ===== Waarden uit Peil: één configuratieplek =====
// Alle standaardwaarden hieronder komen uit Peil (het parameterregister van Communities Abroad) of zijn
// als aanname gemarkeerd. Per waarde staan bron en jaar erbij. Peil-id's verwijzen naar peil/waarden.json;
// tests/peil.test.mjs bewaakt dat beide overeenkomen. Stand van de controle: PEIL_WAARDEN_STAND.
const PEIL_WAARDEN_STAND = '2026-10-24';

// Status: 'vastgesteld' = officiële bron, 'raming' = gemeten gemiddelde van een overheidsinstantie,
// 'aanname' = keuze van de tool (marktprijs of eigen koppeling), zichtbaar als standaard die de gebruiker kan aanpassen.
const PRIJS_INFO = {
  elec:      { waarde: 0.2001, status: 'vastgesteld', peilId: 'p.fr.energie.prijs_elektriciteit_trve',
               bron: 'CRE, tarief réglementé Bleu optie Base, 3 en 6 kVA, TTC, geldig sinds 1 augustus 2026',
               toelichting: 'Het abonnement (145,76 euro per jaar bij 3 kVA, 190,81 euro bij 6 kVA) komt er los bij; de tool rekent het niet mee.' },
  gas:       { waarde: 1.40, status: 'aanname', peilId: 'p.fr.energie.prijs_gas_prix_repere',
               bron: 'SDES/DGEC, gemiddelde huishoudprijs 2025, ongeveer 0,14 euro per kWh',
               toelichting: 'De omrekening naar euro per m³ (10 kWh per m³) is een aanname van de tool.' },
  // Bron: SDES DiDo, Conjoncture mensuelle de l'énergie, prix ménages pétrole, fioul domestique 2.000 tot 4.999 liter TTC,
  // maandgemiddelde november 2026: 165,53 euro per 100 liter. In Peil vastgesteld, gecontroleerd op 14-12-2026 (registerversie 1.18.41).
  fioul:     { waarde: 1.6553, status: 'aanname', peilId: 'p.fr.energie.prijs_fioul',
               bron: 'SDES, gemiddelde huishoudprijs stookolie (levering 2.000 tot 4.999 liter), november 2026, TTC' },
  pellet:    { waarde: 0.38, status: 'aanname', peilId: 'p.fr.energie.prijs_pellets',
               bron: 'ADEME, prijzen 2025, geleverd los gestort, 83 euro per MWh PCI, omgerekend met 4,6 kWh per kg (DPE-waarde)' },
  wood:      { waarde: 90, status: 'aanname', peilId: 'p.fr.energie.prijs_hout',
               bron: 'ADEME, prijzen 2025, ongeveer 0,05 euro per kWh',
               toelichting: 'De omrekening naar euro per stère (1.800 kWh per stère) is een aanname van de tool.' },
  propaan:   { waarde: 1.80, status: 'aanname', peilId: 'p.fr.energie.prijs_propaan',
               bron: 'eigen schatting van de tool, geen overheidsbron' },
  petroleum: { waarde: 2.00, status: 'aanname', peilId: 'p.fr.energie.prijs_petroleum',
               bron: 'eigen schatting van de tool, geen overheidsbron' }
};
const PRICE_DEFAULTS_USER = { elec: PRIJS_INFO.elec.waarde, gas: PRIJS_INFO.gas.waarde, fioul: PRIJS_INFO.fioul.waarde, pellet: PRIJS_INFO.pellet.waarde, wood: PRIJS_INFO.wood.waarde, propaan: PRIJS_INFO.propaan.waarde, petroleum: PRIJS_INFO.petroleum.waarde };
const ENERGY_UNITS        = { elec: '€/kWh', gas: '€/m³', fioul: '€/L', pellet: '€/kg', wood: '€/stère', propaan: '€/L', petroleum: '€/L' };
const KWH_CONVERSION      = { elec: 1, gas: 10, fioul: 10, pellet: 4.6, wood: 1800, propaan: 7.1, petroleum: 10 };
// Tekst bij de prijzen, in gewone taal.
const PRIJS_UITLEG = 'Dit zijn standaardprijzen: pas ze aan naar uw factuur. Elektriciteit volgt het officiële gereguleerde tarief (tarif réglementé, CRE, sinds 1 augustus 2026); stookolie is het gemiddelde van november 2026 (SDES) en de overige prijzen zijn gemiddelden uit 2024 of 2025, dus een aanname. Een abonnement rekent de tool niet mee: dat komt er los bij.';

// Apparaatverbruik per jaar: raming, gemiddelde volgens ADEME. Het verbruik van uw eigen apparaten kan afwijken.
// bron A: ADEME, "Électricité: quels appareils consomment le plus", bijgewerkt 7 mei 2026.
// bron B: ADEME, panel ElecDom, mediaan over de meetjaren 2019 tot 2024.
const APPARATEN_PEIL_ID = 'p.fr.energie.apparaatverbruik_per_jaar';
const APPARATEN_UITLEG = 'Gemiddeld volgens ADEME, uw verbruik kan afwijken. Waar een apparaat geen ADEME-cijfer heeft (IT en kleine verbruikers) is het een aanname.';
const DEFAULT_APPLIANCES = [
  { key: 'fridge', label: 'Koelkast/vriezer', kwh: 315, on: true,  status: 'raming',  bron: 'ADEME 2026, koel-vriescombinatie' },
  { key: 'wash',   label: 'Wassen/drogen',    kwh: 265, on: true,  status: 'raming',  bron: 'ADEME 2026, wasmachine 85 plus droger 180' },
  { key: 'dish',   label: 'Vaatwasser',       kwh: 133, on: true,  status: 'raming',  bron: 'ADEME ElecDom, mediaan' },
  { key: 'oven',   label: 'Oven',             kwh: 125, on: false, status: 'raming',  bron: 'ADEME ElecDom, mediaan' },
  { key: 'tv',     label: 'TV/audio',         kwh: 155, on: true,  status: 'raming',  bron: 'ADEME 2026, televisie' },
  { key: 'it',     label: 'Computer/IT',      kwh: 100, on: true,  status: 'aanname', bron: 'eigen schatting van de tool' },
  { key: 'lights', label: 'Verlichting',      kwh: 89,  on: true,  status: 'raming',  bron: 'ADEME ElecDom, mediaan' }
];
// ===== Einde waarden uit Peil =====
// U-waarden (W/m²K) per isolatieniveau. Bron: DPE-methode 3CL (arrêté van 31 maart 2021, annexe 1), standaardwaarden per bouwperiode, klimaatzone H2, woningen zonder elektrische verwarming.
// De methode kent geen isolatieniveaus maar bouwperiodes. De koppeling is een aanname van de tool: niet geïsoleerd = voor 1975, matig = 1983 tot 1988, goed = 2006 tot 2012, zeer goed = vanaf 2013.
// Dak: zolder (combles). Raam: de methode werkt per glastype en kozijn; enkel glas Uw 4,9 en hoogrendementsdubbelglas met Ug 1,4 (Uw 1,6) zijn de waarden voor een draaiend PVC-kozijn; voor dubbelglas bestaat geen vaste standaardwaarde, Uw volgt uit Ug en het kozijn. Oud dubbelglas 2,8 en triple 1,0 zijn aannames.
const U_PEIL_ID = 'p.fr.energie.u_waarden_isolatieniveau';
const U_PRESETS = {
  wall:  { 'Niet geïsoleerd': 2.5, 'Matig (1983–88)': 0.84, 'Goed (2006–12)': 0.36, 'Zeer goed (vanaf 2013)': 0.23 },
  roof:  { 'Niet geïsoleerd': 2.5, 'Matig (1983–88)': 0.32, 'Goed (2006–12)': 0.20, 'Zeer goed (vanaf 2013)': 0.14 },
  floor: { 'Niet geïsoleerd': 2.0, 'Matig (1983–88)': 0.74, 'Goed (2006–12)': 0.27, 'Zeer goed (vanaf 2013)': 0.23 },
  win:   { 'Enkel glas': 4.9, 'Oud dubbelglas': 2.8, 'Modern HR(+)': 1.6, 'Triple HR++': 1.0 }
};
const U_UITLEG = 'Standaardwaarden uit de DPE-methode (3CL) per bouwperiode, klimaatzone H2. De methode kent geen isolatieniveaus: dat matig bij 1983–88 hoort, goed bij 2006–12 en zeer goed bij vanaf 2013 is een aanname van deze tool. Bij ramen hangt de waarde af van glastype en kozijn: enkel glas (Uw 4,9) en hoogrendementsdubbelglas met Ug 1,4 (Uw 1,6) gelden voor een draaiend PVC-kozijn; voor dubbelglas bestaat geen vaste standaardwaarde, Uw volgt uit Ug en het kozijn. Oud dubbelglas (2,8) en triple (1,0) zijn aannames.';
// ===== Einde U-waarden uit Peil =====
const HEAT_MAIN_DEF = [ { key: 'elec', label: 'Elektrisch (direct)', priceKey: 'elec' }, { key: 'hp', label: 'Warmtepomp (SCOP)', priceKey: 'elec' }, { key: 'gas', label: 'Aardgas (ketel η)', priceKey: 'gas' }, { key: 'fioul', label: 'Fioul (olie, η)', priceKey: 'fioul' }, { key: 'pellet', label: 'Pellet (η)', priceKey: 'pellet' }, { key: 'wood', label: 'Hout (η)', priceKey: 'wood' }, { key: 'propaan', label: 'Propaan (η)', priceKey: 'propaan' }, { key: 'petroleum', label: 'Petroleum (η)', priceKey: 'petroleum' } ];
const HEAT_AUX_DEF = [ { key: 'none', label: 'Geen bijverwarming', priceKey: null }, { key: 'inverter', label: 'Inverter‑airco (SCOP)', priceKey: 'elec' }, { key: 'elec', label: 'Elektrisch (direct)', priceKey: 'elec' }, { key: 'pellet', label: 'Pellet (η)', priceKey: 'pellet' }, { key: 'wood', label: 'Hout (η)', priceKey: 'wood' }, { key: 'propaan', label: 'Propaan (η)', priceKey: 'propaan' } ];
const DHW_TYPES_DEF = [ { key: 'elec', label: 'Boiler elektrisch', priceKey: 'elec' }, { key: 'gas', label: 'Gasgeiser/ketel (η)', priceKey: 'gas' }, { key: 'hp', label: 'WP‑boiler (SCOP)', priceKey: 'elec' } ];
const POOL_HEAT_DEF = [ { key: 'none', label: 'Geen verwarming', priceKey: null }, { key: 'elec', label: 'Elektrisch', priceKey: 'elec' }, { key: 'gas', label: 'Gas (η)', priceKey: 'gas' }, { key: 'hp', label: 'Warmtepomp (SCOP)', priceKey: 'elec' } ];
const FAQ_CONTENT = [ { q: "Hoe betrouwbaar is de uitkomst?", a: "De tool gebruikt fysisch onderbouwde formules en realistische default-waarden. Het blijft een benadering, geen officieel DPE/audit. Nauwkeurigheid stijgt met goede invoer." }, { q: "Wat betekenen U-waarde, R-waarde en Σ(U·A)?", a: "<b>U-waarde</b> (W/m²K): warmtedoorgang; hoe lager, hoe beter. <b>R-waarde</b> (m²K/W): warmteweerstand; hoe hoger, hoe beter. Het transmissieverlies wordt geschat via <b>Htr = Σ(U · A)</b>, in W/K." }, { q: "Wat is n (ACH) en Hvent?", a: "<b>n (ACH)</b> = luchtwisselingen per uur. Ventilatieverlies: <b>Hvent = 0,34 · n · V</b> (W/K), met V het verwarmde volume in m³. De factor 0,34 is een fysische constante voor lucht." }, { q: "Wat zijn HDD (graaddagen)?", a: "<b>HDD</b> (Heating Degree Days) is een maat voor de jaarlijkse stookbehoefte. Jaarwarmtevraag: <b>E ≈ H · HDD · 24 / 1000</b> (in kWh/j)." }, { q: "Wat is SCOP/COP?", a: "<b>SCOP</b> (Seasonal COP) is de seizoensprestatie van een warmtepomp. Elektriciteitsvraag ≈ warmtevraag / SCOP. Bij vorst daalt de momentane COP." } ];
const ICONS = { building: `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\" class=\"w-6 h-6\"><path d=\"M3.75 21.75a.75.75 0 01.75-.75h15a.75.75 0 010 1.5h-15a.75.75 0 01-.75-.75zM4.5 9.75a.75.75 0 01.75-.75h13.5a.75.75 0 010 1.5H5.25a.75.75 0 01-.75-.75zM4.5 15.75a.75.75 0 01.75-.75h13.5a.75.75 0 010 1.5H5.25a.75.75 0 01-.75-.75zM8.25 2.25a.75.75 0 01.75.75v16.5a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75zM15.75 2.25a.75.75 0 01.75.75v16.5a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75z\"></path></svg>`, fire: `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\" class=\"w-6 h-6\"><path d=\"M15.362 4.362a1.75 1.75 0 012.474 0 1.75 1.75 0 010 2.474l-5.333 5.333-3.724-3.724a.75.75 0 011.06-1.06l2.664 2.664 5.333-5.333a.75.75 0 01-1.06-1.06l-5.333 5.333-2.664-2.664a1.75 1.75 0 010-2.474 1.75 1.75 0 012.474 0l2.664 2.664 5.333-5.333z\"></path></svg>`, bolt: `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\" class=\"w-6 h-6\"><path d=\"M3.75 12h16.5m-16.5 3.75h16.5M3.75 19.5h16.5M5.25 4.5h13.5c.828 0 1.5.672 1.5 1.5v3.75c0 .828-.672 1.5-1.5 1.5H5.25c-.828 0-1.5-.672-1.5-1.5V6c0-.828.672-1.5 1.5-1.5z\"></path></svg>`, beaker: `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\" class=\"w-6 h-6\"><path d=\"M9.75 21.75a.75.75 0 01-.75-.75V11.25a.75.75 0 011.5 0v9.75a.75.75 0 01-.75-.75zM14.25 21.75a.75.75 0 01-.75-.75V11.25a.75.75 0 011.5 0v9.75a.75.75 0 01-.75-.75zM12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zm0 18a8.25 8.25 0 100-16.5 8.25 8.25 0 000 16.5z\"></path></svg>`, currency: `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\" class=\"w-6 h-6\"><path d=\"M12 1.5a.75.75 0 01.75.75v1.5a.75.75 0 01-1.5 0v-1.5A.75.75 0 0112 1.5zM18.75 6a.75.75 0 000-1.5h-1.5a.75.75 0 000 1.5h1.5zM12 21a.75.75 0 01-.75-.75v-1.5a.75.75 0 011.5 0v1.5A.75.75 0 0112 21zM5.25 6a.75.75 0 000-1.5h-1.5a.75.75 0 000 1.5h1.5z\"></path></svg>`, faq: `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\" class=\"w-6 h-6\"><path d=\"M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z\"></path></svg>`, debug: `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\" class=\"w-6 h-6\"><path d=\"M11.42 15.17L17.17 20.92M5.58 11.42L11.33 17.17M12.75 5.58L18.5 11.33M6.92 6.92L12.67 12.67M3.08 15.17L8.83 20.92M9.75 3.08L15.5 8.83M16.58 5.58L22.33 11.33M11.33 1.25L17.08 7M18.5 1.25L24.25 7\"></path></svg>` };

function App() {
    // ...helpers, state, and calculations as before...

    // --- Floating Euro Button as React Component ---
    function FloatingEuroButton() {
        const costSummary = results
            ? `Jaarlijkse kosten: ${money(results.totalCost)} (${money(results.perMonth)}/maand)`
            : "Vul uw gegevens in voor een berekening.";

        return (
            <div
                style={{
                    position: 'sticky',
                    top: 0,
                    zIndex: 1000,
                    width: '100%',
                    background: 'linear-gradient(90deg, #fff 80%, #ffe600 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    padding: '0.5rem 1.5rem',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.07)'
                }}
            >
                <button
                    style={{
                        background: 'var(--brand-color)',
                        color: 'white',
                        fontWeight: 'bold',
                        fontSize: '1.3rem',
                        borderRadius: '40px',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
                        padding: '0.5rem 1.5rem',
                        border: 'none',
                        cursor: results ? 'pointer' : 'not-allowed',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem'
                    }}
                    title="Bekijk direct uw jaarlijkse kosten"
                    aria-label="Bekijk kosten"
                    disabled={!results}
                >
                    <span style={{ fontSize: '1.7rem' }}>€</span>
                    <span>{costSummary}</span>
                </button>
            </div>
        );
    }

    // --- UI (the rest unchanged, except insert <FloatingEuroButton /> at the top) ---
    return (
        <div>
            <FloatingEuroButton />
            {/* ...the rest of your calculator UI... */}
        </div>
    );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App />);