# Frites Atelier site-code

De eigen CSS en JavaScript van de Webflow-site van Frites Atelier. Webflow laadt ze via jsDelivr, zodat de code niet in de custom-code-velden van Webflow staat (die hebben een limiet).

| Bestand | Wat | In Webflow |
|---|---|---|
| `site.css` | vloeiende root-fontgrootte, rich text, focus, en verder alleen wat Webflow niet zelf kan | site-head, als `<link>` |
| `site.js` | attribuutmodules (`data-f-*`) | site-footer, als `<script>` |
| `test/index.html` | lokale testpagina voor alle modules | niet |

De repository is publiek: zet er nooit sleutels, tokens of interne documentatie in.

## In Webflow

Site settings > Custom code. Staat er andere code in dezelfde blokken (bijvoorbeeld Google Tag Manager), dan blijft die staan.

```html
<!-- head -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/WEAREBORING/frites-atelier@<tag>/site.min.css">
<!-- footer -->
<script src="https://cdn.jsdelivr.net/gh/WEAREBORING/frites-atelier@<tag>/site.min.js"></script>
```

- Altijd een tag, nooit `@main`: jsDelivr bewaart een branch tot 7 dagen in de cache, een tag verandert nooit.
- Het script zonder `defer` of `async`: `data-f-form` moet draaien vóór webflow.js het formulier start.
- `.min.` maakt jsDelivr zelf.

## Een wijziging uitbrengen

1. Pas `site.js` of `site.css` aan en hoog het versienummer in de eerste commentaarregel op.
2. Test lokaal met `test/index.html`.
3. Commit, tag en push: `git tag vX.Y.Z && git push && git push --tags`. Eén tag per release, ook als maar één bestand wijzigt.
4. Controleer dat jsDelivr de nieuwe versie geeft: `curl -s https://cdn.jsdelivr.net/gh/WEAREBORING/frites-atelier@vX.Y.Z/site.js | head -1`. Vraag daarna ook `site.min.js` en `site.min.css` op tot ze 200 geven: jsDelivr maakt de `.min`-bestanden pas bij het eerste verzoek, en dat eerste verzoek kan in de browser mislukken (dan draait site.js niet). Gaf de push een fout (GitHub gaf soms 500, soms alleen op de tag), controleer dan `main` en de tag met `git ls-remote origin`.
5. Lees het head- en footerblok in Webflow (`get_site_freeform_code`), vervang alleen de tag in de link en schrijf het blok terug (`set_site_freeform_code`).
6. Publiceer naar webflow.io en controleer de pagina in de browser.

Terugdraaien: zet de vorige tag terug in Webflow en publiceer.

## Pagina-code

Code die maar op één pagina hoort, staat in een eigen map met een eigen tag (`<pagina>-vX.Y.Z`) en gaat als `<script>` in de footer-code van alleen die pagina. Nu:

| Map | Pagina | Tag | In Webflow |
|---|---|---|---|
| `wholesale/` | `/wholesale-nieuw` (later `/wholesale`) | `wholesale-v1.4.0` | een kort terugvalscript en daarna `<script src="https://cdn.jsdelivr.net/gh/WEAREBORING/frites-atelier@wholesale-v1.4.0/wholesale/wholesale.min.js" data-mapbox-token="pk..." defer></script>` (de publieke Mapbox-sleutel staat alleen in Webflow, niet in deze repo) |

`wholesale/wholesale.js` is de flow van de sample box (kaart, stappen, partners, verborgen velden); `wholesale/world.svg` is de kaart, gemaakt met `wholesale/tools/build-map.mjs`. Het terugvalscript in de footer-code (vóór de script-tag) zet na 4 seconden `data-f-fallback` op de flow als `wholesale.js` dan nog niet klaar is; de CSS in Webflow toont dan het formulier voor het salesteam. Uitleg per attribuut staat in de projectrepo (`docs/code.md`). Uitbrengen zoals hierboven, maar met een `wholesale-vX.Y.Z`-tag en de link in de footer-code van de pagina.

## Toegang

Frites Atelier past deze code zelf aan, met Claude Code in de map `frites-atelier-website/` (die zet de repository in `site/`). Wie code uitbrengt, heeft schrijfrechten op deze repository nodig: voeg die persoon toe onder Settings > Collaborators. Lezen kan iedereen, want de repository is publiek.

Gaat de repository later naar een andere eigenaar (bijvoorbeeld een GitHub-organisatie van de klant), zet dan na de verhuizing de nieuwe eigenaar in beide jsDelivr-links in Webflow (`gh/<eigenaar>/<repo>@<tag>`) en in `frites-atelier-website/CLAUDE.md`.
