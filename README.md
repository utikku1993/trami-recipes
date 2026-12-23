# Trami recipes (PWA)

An offline recipe app for high-protein, low-carb, low-fat lacto-vegetarian cooking (dairy, but no eggs, meat, fish or gelatine).
Plain HTML, CSS and JavaScript with no build step, no dependencies and no server-side code. Your plan, saved recipes and
shopping list stay in the browser's private storage (IndexedDB) on your phone.

## Features
- **Today**: breakfast, lunch and dinner within 1000 kcal and at least 120 g protein, with an optional dessert that still fits.
- **Recipes**: search, plus filters by continent, sub-region, country, Indian state, ingredient, time, washing-up, meal prep and vegan.
- **Cooking mode**: one step at a time in large type, with the screen kept on.
- **Shopping**: ingredients added up over all chosen recipes.
- **Saved**: favourites, and backup to a file.

Recipes have been checked by calculation but not all have been cooked. Nutrition uses typical values. This is not medical or dietary advice.

## Layout
- `app/`: the whole app. Deploy this folder as-is.
- `test/`: unit tests for the planner, filters, amounts, shopping list, backup and the recipe rules.
- `tools/`: icon generator, build checks (size, no network calls, CSP, offline list), recipe export and a local server.

## Commands
    npm test        # unit tests
    npm run check   # size budget, no remote URLs or network APIs, CSP, offline cache list
    npm run serve   # http://localhost:8080 for desktop testing

## Installing on your phone
Open the published address once, then:
- **Android (Chrome)**: menu, then *Add to home screen* or *Install app*.
- **iPhone (Safari)**: Share, then *Add to Home Screen*.

After that it works without internet, and updates itself when you open it online.

## Credits
Photos show similar dishes, not these exact recipes. They come from Wikimedia Commons under open licences; the author and licence are
shown on each recipe. Photos were cropped and resized. Font: Anek Latin, SIL Open Font License (`app/fonts/OFL.txt`).
