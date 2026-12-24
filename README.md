# AURA

Zelfstandige noorderlichtmonitor voor Noord-Europa, passend bij NORD. Statische PWA, zonder account, framework, API-sleutel of eigen backend. Open https://aura.studiozes.nl (mits DNS en HTTPS gereed) op iPhone/Safari en voeg toe aan beginscherm.

## Ontwerp

- **Nu:** recente regionale FMI R-index (binnen 200 km voor index; tot 450 km uitsluitend context) en eventueel OVATION rond de huidige tijd. Geen gelijkstelling van model, magneetveld en oogwaarneming.
- **Komend uur:** OVATION-waarde op de aangegeven voorspeltijd, gecombineerd met weer en zonshoogte rond die tijd. Lokale indicatie; niet zien is mogelijk. Richting gebruikt bolgeometrie en een aangenomen hoogte van 110 km; indicatief, niet gegarandeerd.
- **Vandaag/nacht:** beste aaneengesloten donkere, heldere periode; tik op uren voor details. Kp is alleen context. Nachtgroepering loopt vanaf lokale middag. Optionele ECMWF IFS-modelvergelijking via Open-Meteo is een indicatie van modelverschillen, geen statistische zekerheid.
- **Komende nachten:** maximaal vijf nachten met lokaal zicht en beschikbare globale 3-uurs-Kp-waarden tijdens duisternis. Losse 27-daagse Kp en 45-daagse Ap-trend; nooit een lokale kans.
- **Verdieping:** actuele Bz, Bt, snelheid, gemeten Bz-trend (minimaal drie verschillende metingen over minstens tien minuten, zonder grote gaten), FMI RX-verwachting en bandbreedte waar beschikbaar, globale Kp, wolkenlagen, zicht, neerslag, zon, indicatieve maanpositie. Links naar webcams, actuele waarschuwingen en monitors.
- **Offline:** cache-first applicatieschil, compacte regionale OVATION-grid en laatst opgehaalde data in lokale opslag. Exacte GPS en GPS-weer niet opgeslagen. Weer voor vaste plaatsen is maximaal 3 uur bruikbaar voor huidige indices, maximaal 24 uur voor planning. Geen verse score wanneer de benodigde activiteit of weerdata verouderd is. Download routeweer vrijwillig vooraf. Bij zwak netwerk, databesparing of time-out worden zware modeldownloads gepauzeerd; expliciete knop voor eenmalige download. Kleine feeds eerst, beperkte frequenties, backoff bij fouten en geen achtergrondpolling als pagina niet zichtbaar. Offline is geen live voorspelling; iOS kan opslag wissen.

## Bronnen

- [NOAA SWPC](https://www.swpc.noaa.gov/): OVATION (30–90 minuten vooruit; bij ontbrekende zonnewind mogelijk zonder vooruitblik), Kp, 3-uursverwachting, compacte zonnewind-samenvattingen, 27-daagse outlook en 45-daagse Ap-outlook. [OVATION](https://www.swpc.noaa.gov/products/aurora-30-minute-forecast).
- [FMI Space Weather](https://space.fmi.fi/): R-index en RX, CC BY 4.0; regionale magnetische verstoringen, geen onafhankelijke zichtkans.
- [Open-Meteo](https://open-meteo.com/): uurweer (wolkenlagen, zicht, neerslag) en optionele ECMWF IFS-modelvergelijking. Weerdata © Open-Meteo, CC BY 4.0. De basismodelkeuze is automatisch en kan dezelfde modelketen bevatten.
- Referentielinks (geen geïntegreerde feeds): [Noorderlichtjagers](https://www.noorderlichtjagers.nl/monitor/), NOSWE, GFZ Hp30/Hp60, NOAA waarschuwingen, FMI, Aurorasaurus.

## Beperkingen en tests

De kijkindex 1–10 is een transparante, conservatieve beslisheuristiek (geen statistisch gekalibreerde kans). Afstand beperkt invloed van FMI. Tegenstrijdige signalen verlagen de index; de hoogste waarde wordt niet klakkeloos overgenomen. Wolken en duisternis kunnen de index beperken. De metingen zeggen niets over de exacte aanvang. Het model kan sterke lokale aurora missen; de maan wordt niet als uitsluitingsfactor gebruikt. Kijk zelf ook naar de hemel. Vermijd onveilige stops of verplaatsingen uitsluitend op basis van AURA.

Geen buildstap. Test: `node --test core.test.js`, lokaal serveren met `python3 -m http.server 8000`. Productie vereist HTTPS voor GPS en service worker. Live API's kunnen onbereikbaar zijn of browser-CORS beperken; bronstatus toont de gebruikte meet- en ophaaltijden. Index moet nog in praktijk worden gevalideerd. GPS gebruikt de tijdzone van het apparaat, vaste plaatsen die van de plaats.
