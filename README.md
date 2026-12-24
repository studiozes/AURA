# AURA v3

Zelfstandige noorderlichtmonitor voor Noord-Europa, passend bij NORD. Statische PWA, zonder account, framework, API-sleutel of eigen backend. Open https://aura.studiozes.nl (mits DNS en HTTPS gereed) op iPhone/Safari en voeg toe aan beginscherm.

## Ontwerp (v3)

- **Nu:** recente regionale FMI R-index (binnen 200 km voor index; tot 450 km uitsluitend context) en OVATION rond de huidige tijd (ook uit eerdere versies van het model die inmiddels geldig zijn). Sterke en recente R-index (maximaal 15 minuten oud) met donkere, voldoende open hemel leidt tot direct kijkadvies, zelfs bij een rustige modelindicatie. Geen gelijkstelling van model, magneetveld en oogwaarneming.
- **Korte verwachting:** OVATION-waarde op de aangegeven voorspeltijd, gecombineerd met weer en zonshoogte rond die tijd. Lokale indicatie; niet zien is mogelijk. Richting gebruikt bolgeometrie en een aangenomen hoogte van 110 km; indicatief, niet gegarandeerd.
- **Vandaag/nacht:** beste aaneengesloten donkere, heldere periode in de huidige lokale nacht, anders de volgende nacht binnen 24 uur; tik op uren voor details. Kp is alleen context. Nachtgroepering loopt vanaf lokale middag. Optionele ECMWF IFS-modelvergelijking via Open-Meteo is een indicatie van modelverschillen, geen statistische zekerheid.
- **Komende nachten:** maximaal vijf nachten met lokaal zicht en beschikbare globale 3-uurs-Kp-waarden tijdens duisternis. Losse 27-daagse Kp en 45-daagse Ap-trend; nooit een lokale kans.
- **Verdieping:** actuele Bz, Bt, snelheid, gemeten Bz-trend (minimaal drie verschillende metingen over minstens tien minuten, zonder grote gaten), FMI RX-verwachting en bandbreedte waar beschikbaar, globale Kp en GFZ Hp30 (afgeronde halfuren), de compacte NOAA Geospace-zonnewindreeks, gemiddelde Bz over 20 minuten, protonendruk en verwachte passage bij de modelgrens, wolkenlagen, zicht, neerslag, zon, indicatieve maanpositie. Links naar webcams, actuele waarschuwingen en monitors.
- **Offline:** cache-first applicatieschil, maximaal acht compacte regionale OVATION-grids en laatst opgehaalde data in lokale opslag. Exacte GPS en GPS-weer niet opgeslagen. Weer voor vaste plaatsen is maximaal 3 uur bruikbaar voor huidige indices, maximaal 24 uur voor planning. Geen verse score wanneer de benodigde activiteit of weerdata verouderd is. Download routeweer vrijwillig vooraf. Bij zwak netwerk, databesparing of time-out worden zware modeldownloads gepauzeerd; expliciete knop voor eenmalige download. Kleine feeds eerst, beperkte frequenties, backoff bij fouten en geen achtergrondpolling als pagina niet zichtbaar. Offline is geen live voorspelling; iOS kan opslag wissen.

## Bronnen

- [NOAA SWPC](https://www.spaceweather.gov/): OVATION (30–90 minuten vooruit; bij ontbrekende zonnewind mogelijk zonder vooruitblik), Kp, 3-uursverwachting, [compacte Geospace-zonnewindreeks](https://services.swpc.noaa.gov/products/geospace/) (met samenvattingen als terugval), 27-daagse outlook en 45-daagse Ap-outlook. [OVATION](https://www.spaceweather.gov/products/aurora-30-minute-forecast).
- [FMI Space Weather](https://space.fmi.fi/): R-index en RX, CC BY 4.0; regionale magnetische verstoringen, geen onafhankelijke zichtkans. RX is een magnetisch bereik in nT; het voorspelde interval heeft 90% dekking volgens FMI, niet 90% kans op aurora.
- [Open-Meteo](https://open-meteo.com/): uurweer (wolkenlagen, zicht, neerslag) en optionele ECMWF IFS-modelvergelijking. Weerdata © Open-Meteo, CC BY 4.0. De basismodelkeuze is automatisch en kan dezelfde modelketen bevatten.
- [GFZ Hp30](https://kp.gfz.de/en/hp30-hp60/data): open index met halfuurresolutie, CC BY 4.0, globale context.
- Referentielinks (geen geïntegreerde feeds): [Noorderlichtjagers](https://www.noorderlichtjagers.nl/monitor/), NOSWE, NOAA waarschuwingen, FMI, Aurorasaurus.

## Beperkingen en tests

De kijkindex 1–10 is een transparante, conservatieve beslisheuristiek (geen statistisch gekalibreerde kans). Afstand beperkt invloed van FMI. Tegenstrijdige signalen worden benoemd; een recente sterke lokale R-index kan juist direct kijkadvies rechtvaardigen. Dit is een bewust conservatieve keuze tegen gemiste kansen, geen optische bevestiging. Wolken en duisternis kunnen de index beperken. De metingen zeggen niets over de exacte aanvang. Het model kan sterke lokale aurora missen; de maan wordt niet als uitsluitingsfactor gebruikt. Kijk zelf ook naar de hemel. Vermijd onveilige stops of verplaatsingen uitsluitend op basis van AURA.

Geen buildstap. Test: `node --test core.test.js`, lokaal serveren met `python3 -m http.server 8000`. Productie vereist HTTPS voor GPS en service worker. Live API's kunnen onbereikbaar zijn of browser-CORS beperken; bronstatus toont de gebruikte meet- en ophaaltijden. Index moet nog in praktijk worden gevalideerd. Eigen oog- of camerawaarnemingen zijn vrijwillig, alleen lokaal opgeslagen (max. 250) en exporteerbaar voor latere validatie. Geen automatische melding op een vergrendelde telefoon. GPS gebruikt de tijdzone van het apparaat, vaste plaatsen die van de plaats.
