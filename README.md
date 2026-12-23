# AURA

Een zelfstandige noorderlichtmonitor voor Noord-Europa. AURA is gebouwd als statische webapp in de stijl van NORD, zonder account, framework, sleutel of eigen backend. Open AURA op een HTTPS-host (bijvoorbeeld GitHub Pages) en voeg de website desgewenst aan het beginscherm toe.

## Gebruik

- Kies een plaats of geef eenmalig GPS-toestemming. GPS-coördinaten worden niet opgeslagen; Open-Meteo ontvangt ze om het weer op te halen.
- **Nu:** de kijkindex (1–10) combineert de nabije NOAA OVATION-modelindicatie en, indien lokaal beschikbaar, de FMI R-index met het actuele verwachte zicht en de berekende zonshoogte.
- **Komende 24 uur:** kijkomstandigheden per twee uur (op basis van uurlijkse weerdata), inclusief beste aaneengesloten venster. Een helder tijdvak betekent niet dat er aurora is.
- **Komende dagen:** lokaal zicht en beschikbare globale 3-uurs-Kp-verwachting naast elkaar. Een 27-daagse NOAA-trend staat apart.
- Uitklapbaar: bronstatus, meetgegevens, webcams en specialistische monitors.

De index is een **heuristiek**, niet gekalibreerd op gemeten waarnemingen of een percentage. De OVATION-waarde in de omgeving wordt afstandsgewogen tot 450 km, niet als letterlijke zichtkans gebruikt. FMI is een regionaal magneetveldmeetsignaal, geen onafhankelijke waarschijnlijkheid; de sterkste van beide signalen wordt gebruikt, niet opgeteld. De index kan daardoor conservatief of juist te optimistisch zijn. Zonshoogte, bewolking, neerslag en meteorologisch zicht maken de observatie-inschatting lokaal. Geen numerieke score bij ontbrekende essentiële data; overdag wordt de kijkindex 1. Kp en upstream-zonnewind zijn context, geen vermenigvuldigingsfactor. Geen voorspelling van exact aanvangstijdstip. L1-reistijd is een grove indicatie, geen waarschuwing.

## Bronnen

- [NOAA SWPC](https://www.swpc.noaa.gov/): OVATION, Kp, moderne Kp-voorspelling, actuele zonnewind- en Bz-samenvattingen, 27-daagse outlook.
- [FMI Space Weather](https://space.fmi.fi/): R-index, CC BY 4.0; dichtstbijzijnde recente station binnen 450 km en maximaal 3 graden breedtegraadverschil.
- [Open-Meteo](https://open-meteo.com/): uurlijkse bewolking (totaal, laag, midden, hoog), zicht en neerslag. Weerdata © Open-Meteo, CC BY 4.0.
- Externe specialistische links: Noorderlichtjagers, NOSWE, FMI regionale prognose, GFZ Hp30/Hp60 en Aurorasaurus. Dit zijn links, geen geïntegreerde databronnen.

API's kunnen tijdelijk niet beschikbaar zijn of browser-CORS beperken. Requests zijn onafhankelijk, worden afgebroken na 18 seconden en alleen actuele gegevens worden gebruikt voor scores. De status vermeldt het ophalen én indien mogelijk het meettijdstip. De service worker bewaart uitsluitend de applicatieschil; geen verouderde metingen als live data. De kaart is bewust weggelaten ten gunste van focus. GPS-tijdzone volgt de ingestelde tijdzone van het apparaat; de vaste plaatsen gebruiken de tijdzone van de locatie.

## Techniek

`index.html`, `style.css`, `app.js`, `core.js` (zuivere berekening), `sw.js`, PWA-manifest. Geen buildstap. Test lokaal met `node --test core.test.js` en bijvoorbeeld `python3 -m http.server 8000`. Browser-API's worden op HTTPS of localhost ondersteund.

De initiële index moet tijdens echte waarnemingen nog gevalideerd worden. Geen verkeers-, veiligheids- of reisbeslissingen uitsluitend op AURA baseren.
