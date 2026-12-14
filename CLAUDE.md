# CLAUDE.md

Repo: Energiecalculator-Frankrijk-door-Nederlanders.fr

## Wat dit is

De Energie- & Kostencalculator Frankrijk (titel in index.html: "Energie- & Kostencalculator Frankrijk | InfoFrankrijk.com"). Een React-app zonder build, bedoeld voor Nederlanders in Frankrijk. De README bevat alleen de reponaam.

## Live adres

Niet in de repo vastgelegd.

## Opbouw

- index.html: laadt React 18, ReactDOM en Babel standalone via unpkg en script.js als text/babel.
- script.js: de hele app (JSX), met standaardwaarden uit Peil tussen de markeringen "Waarden uit Peil" en "Einde waarden uit Peil" (prijzen) en "U-waarden uit Peil".
- style.css: opmaak.
- peil/waarden.json: kopie van de waarden uit Peil, het parameterregister van Communities Abroad (stand 2026-10-24, registerversie 1.7.0).
- peil/engine-hash.json: vastgelegde sha256 van het prijzenblok in script.js. Dit blok is gelijk aan dat in engine/engine.js van energieportaal.
- tests/peil.test.mjs: vergelijkt script.js met peil/waarden.json en de hash (geen netwerk, geen afhankelijkheden).
- .github/workflows/peil-controle.yml: draait de peiltest bij elke push, wekelijks op maandag (cron) en handmatig.

## Techniek

Statische site, geen package.json, geen build. React 18 en Babel via CDN (unpkg). Tests: node tests/peil.test.mjs (Node 22 in de workflow). Lettertype Inter zelf gehost in fonts/ (geen verzoek naar Google).

## Externe diensten en namen van omgevingsvariabelen

Geen omgevingsvariabelen. Externe diensten: unpkg (React, ReactDOM, Babel), GitHub Actions voor de peilcontrole.

## Hoe het live gaat

Niet in de repo vastgelegd (geen vercel.json, CNAME of netlify-bestand). Het is een statische site, de pagina noemt InfoFrankrijk.com in de titel.

## Regels en besluiten

- Standaardwaarden komen uit Peil of zijn als aanname gemarkeerd, met bron en jaar per waarde. Peil-id's in script.js verwijzen naar peil/waarden.json, en tests/peil.test.mjs bewaakt dat beide overeenkomen (bron: opmerkingen in script.js en peil/waarden.json).
- Het prijzenblok moet gelijk blijven aan dat in engine/engine.js van energieportaal (bron: peil/engine-hash.json).

Laatst nagelopen: 5 november 2026
