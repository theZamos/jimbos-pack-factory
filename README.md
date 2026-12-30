# Jimbo's Pack Factory

**Use it at [jimbospackfactory.com](https://jimbospackfactory.com).**

A website for making Balatro texture packs without writing code.
Drop in art, name your variants, and download a mod that is ready to install. Packs save in the browser, and a mod can hold
one pack or several.

Exported mods need Lovely and Steamodded. [Malverk](https://github.com/Eremel/Malverk) is optional: with it, players switch and order
packs under **Options → Textures**. Without it, the art shows right away and variants are switched in the mod's own **Config** tab.
Card skins never need Malverk. Players pick them under **Options → Customize Deck**.

## Hosting

It is a plain static site: no build step, no server, no accounts. Put this folder in a GitHub repository, then turn on
**Settings → Pages → Deploy from a branch**. Opening `index.html` through any web server works too.

Everything happens in the visitor's browser. Art is never uploaded.

Visits to jimbospackfactory.com are counted with Cloudflare Web Analytics, which doesn't use cookies. Copies of the site hosted
elsewhere don't count anything.

The `game/` folder holds Balatro's original 2x sheets, so people can see the cards they are replacing. That art belongs to
LocalThunk and is not covered by any licence here. If it ever has to go, delete the folder: the site keeps working and shows
empty outlines instead. The browser tab icon, `favicon.ico` and `icon.png`, is the brush from the game's Paint Brush voucher. The picture for shared links, `share.png`, shows five of the game's original cards. Exported packs only contain original art where the artist chose to use it, or under a changed Soul gem.

## What it supports

- Playing Cards, Jokers, Tarots, Planets, Spectrals, Vouchers, Booster Packs, Decks, Enhanced Cards, Seals, Tags, Blinds, Stakes and Stickers
- The title logo on the main menu
- Jokers, consumables and vouchers from other mods, including new types of consumable (see below)
- Whole sheets, one image per card, or home-made sheets with a mix of things on them, at 1x, 2x or both
- Several packs in one mod, with a coloured Mods menu description and an icon. The description ends with a small credit to this site.
- Playing card skins for any number of cards, with high contrast and other colour versions
- Hovering layers on any card, with or without art under them, and a choice of movements
- Animated blinds, which move in the previews at the game's own speed
- Blind colours
- Locked and undiscovered cards, vouchers, booster packs, decks, tags and blinds, as shown in the collection. The floating question mark can be replaced or hidden
- Saving any card or whole sheet, yours or the original, at 1x or 2x
- A crop screen for images that are the wrong size
- Cards you can pick up and swing around, with the game's own motion
- Variants, and pack icons that follow the player's choice
- New names and descriptions, custom badges
- Balatro's text colours and effects. Underline, strikethrough, outline and custom colours need a recent Steamodded

Not yet: decks, booster packs, enhancements, tags, blinds and stakes from other mods, and importing packs made elsewhere.

## Cards from other mods

The site can't know every mod, so the cards come from the artist's own game. `exporter/PackFactoryExporter` is a small mod with a
button for each installed mod that adds cards. It writes one file with every card's key, name, description, numbers and
original art. Dropping that file on the site adds the mod's cards next to the game's own.

- The exporter already saves every kind of card, so files made today keep working when the site supports more of them.
- The original art stays in the artist's browser. Downloads and saved packs only carry the names and places of the cards.
- Exported packs don't depend on the other mod. Without it, its cards are left out and the rest works.
- After a mod updates, adding a new file replaces the old one. Cards the mod no longer has are kept if a pack has art for them.

## Languages

The site speaks the game's 15 languages. It starts in the browser's language, the menu at the top switches, and a link can ask for
one with `?lang=fr`. Card names, descriptions and badges are the game's own translations. The rest was translated for this site,
so corrections are very welcome.

- `lang/<code>.json` holds the site's own words. The English text is the key, so nothing has to be added for English. `{words}` in
  braces are filled in by the site. A list holds the forms for different numbers: one and more, or one, few and many.
- `lang/game/<code>.json` holds the game's card names and descriptions.
- `fonts/` has the game's fonts: m6x11plus for most languages, and Noto Sans in small pieces for Russian, Chinese, Japanese and Korean.
- A text without a translation shows in English, so new features can be added before they are translated.
- Downloads stay the same in any language, except for texts the artist left empty. Those are filled in with the artist's language.

### Translated packs

Artists can add languages to a pack under Pack info, then Translations. Packs, sets, cards and mods keep those texts in
`tr[language]`, next to the main text, and `pack.langs` lists the languages. In a download they are:

- `translations` on each AltTexture and TexturePack in `main.lua`. `textures.lua` picks the game's language, with and without
  Malverk, and falls back to the main text for each part that has no translation.
- a table with a `default` for card skins, and `localization/<code>.lua` for the Mods menu. Steamodded picks from those.

## Files

| File | What it does |
| --- | --- |
| `js/i18n.js` | The languages: choosing one, fetching its files and filling in texts. |
| `js/data.js` | Every card: its key, name and place on the game's sheet. Add new cards here. |
| `js/text.js` | The original names, descriptions, numbers and badges, recorded from the game's own code. |
| `js/richtext.js` | Balatro's text codes: drawing them like the game, and editing them. |
| `js/engine.js` | Turns a project into `main.lua` and the mod's `.json`, and finds problems. Also runs in Node. |
| `js/runtime.js` | The `textures.lua` that goes into every texture mod. It makes the art work with or without Malverk. |
| `js/mods.js` | Reads the exporter's files and adds the cards of other mods. Also runs in Node. |
| `js/files.js` | Images, sheets, zips and saving. |
| `js/app.js` | The interface. |
| `js/drag.js` | Picking up cards: they tilt, swing and spring back as in the game. Also the sway of the title screen card. |
| `js/background.js` | The swirling background, adapted from the game's title screen. |
| `js/visits.js` | Counts visits, on the live site only. |

An exported zip contains `pack-maker.project`, so the zip itself can be reopened and edited. Each pack keeps the key it got when
it joined the mod (`pack`, `pack_2`, ...), so adding or removing others doesn't reset players' settings.

## Credits

Unofficial fan tool. Balatro and its original art are by LocalThunk, Malverk is by Eremel_, and the m6x11 font is by Daniel Linssen.
The Noto Sans fonts are under the SIL Open Font License, see `fonts/NOTO-LICENSE.txt`.
