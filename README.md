# Raven Knightfall

A 3D action game that runs in the browser: grapple, glide and fight across a rainy city island at night.
It is a plain static website. No server, no database, no accounts, no keys, nothing to pay for.

| Folder or file | What it is |
| --- | --- |
| `src/` | The game. This is what you edit |
| `src/index.html` | The page, menus and styles |
| `src/*.js` | One file per part of the game (`world.js` the city, `cars.js` traffic, `saves.js` progress, `touch.js` phone controls …) |
| `src/autos`, `men`, `sfx`, `fonts`, `vendor` | Cars, people, sounds, fonts, Three.js. All local |
| `version.json` | **The version number. The only place it is written** |
| `CHANGELOG.md` | What changed. The game's "What's new" page is made from it |
| `build.mjs` | Makes `dist/`, the finished website. Needs Node 18 or newer and no packages |
| `dist/` | Made by the build. Never edit it, never commit it |

## Try it on your computer

    npm start

Then open <http://localhost:8080>. (Opening `index.html` by double-click does not work; browsers block that.)
Press Ctrl + C in the terminal to stop.

## Cloudflare Pages settings

In the Cloudflare dashboard: **Workers & Pages** → **Create application** → the link at the bottom that continues to **Pages** →
**Import an existing Git repository** → choose this repository → **Begin setup**.

| Setting | Value |
| --- | --- |
| Project name | `raven-knightfall` (this becomes `raven-knightfall.pages.dev`) |
| Production branch | `main` |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | leave empty |
| Environment variables | none needed |

Optional, once you have your own address: add an environment variable `SITE_URL`, for example `https://your-address`, so that
the preview picture and the search engine files (canonical link, `sitemap.xml`, `robots.txt`) use it. Without it the
`pages.dev` address is used. The text search engines read is in `src/guide/index.html`.

Every push to `main` updates the public game. Every push to another branch gets its own test address
(`https://dev.raven-knightfall.pages.dev` for `dev`; anyone with the link can open it, search engines are told to stay out).

## First push

Make an **empty** repository called `raven-knightfall` on github.com (no README, no licence, no .gitignore). Then, in this folder:

    git init -b main
    git config user.name "YOUR NAME"
    git config user.email "YOUR GITHUB EMAIL"
    git add -A
    git commit -m "Raven Knightfall 1.0.0"
    git remote add origin https://github.com/IbxG/raven-knightfall.git
    git push -u origin main
    git tag v1.0.0
    git push origin v1.0.0
    git switch -c dev
    git push -u origin dev

GitHub does not take your account password here. The easiest way in is the GitHub command line tool: run `gh auth login` once,
choose GitHub.com, HTTPS and "Login with a web browser", and `git push` works from then on.

## Each update

1. Work on `dev`:

       git switch dev

2. Change the game. Then raise the number in `version.json` and add an entry with the same number at the top of `CHANGELOG.md`.
   (The build stops with a message if the two do not match. If you forget to raise the number, the update still goes out,
   but players who already have the game open get no "Update available" button.)
3. Try it: `npm start`
4. Send it to the test address:

       git add -A
       git commit -m "What I changed"
       git push

   Wait for the build (Cloudflare → your project → Deployments), then play at `https://dev.raven-knightfall.pages.dev`.
5. Make it public (here for version 1.0.1):

       git switch main
       git merge dev
       git push
       git tag v1.0.1
       git push origin v1.0.1
       git switch dev

Players in the middle of a game are never interrupted. Next time they come back to the menu they see "Update available".

## Roll back

**At once, without the terminal:** Cloudflare → your project → **Deployments** → find the last good production deployment →
the three dots → **Rollback to this deployment**. The next push to `main` replaces it again, so then also do this:

**In the files:** put the old game back on `dev` and send it out as a *new* version (here: 1.0.1 was bad, 1.0.0 was good):

    git switch dev
    git restore --source=v1.0.0 --staged --worktree .

Now set `version.json` to `1.0.2`, add a `1.0.2` entry to `CHANGELOG.md`, and follow "Each update" from step 3.
Saves are safe: an older game leaves everything it does not know in a newer save untouched.

## Good to know

- **Saves belong to a web address.** Progress made on `raven-knightfall.pages.dev` does not appear by itself on another address.
  Settings → General → "Move my progress" copies it across. Best decide on the final address before you share the game widely.
- **Changing the shape of a save:** raise `SAVE_VERSION` in `src/saves.js` and add one step to `MIGRATE`. Never edit an old step.
- **New picture, sound or model files:** put them in `src/` and write `asset('folder/name.webp')` where the code loads them.
  File names must match exactly, including upper and lower case.
- **Caching:** the page and `version.json` are checked on every visit. Everything in `dist/a/` has a fingerprint in its name and is kept for a year.
- If you later put the game on your own Cloudflare domain, do not add a "Cache Everything" rule for it; it can serve old pages after an update.

## Credits and licences

Three.js (MIT) · car models by Mint (CC0) · gang members: Microsoft Rocketbox avatars (MIT), changed for this game · the raven's body from
MakeHuman and his movements from KayKit Adventurers by Kay Lousberg (CC0) · sounds by Kenney, SFX Kit by Wyzowl, OpenGameArt and Freesound
authors (CC0) · fonts Big Shoulders Display and Barlow (SIL Open Font License). Licence texts are next to the files in `src/`.
The game's own code and art have no licence yet, which means all rights reserved. Add a `LICENSE` file if you want to allow others to use them.
