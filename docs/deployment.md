# Deployment

How to put Interchange on a public website, how to put the project on GitHub, and the other ways to bring the page to the people who use it.

- [Which edition](#which-edition)
- [Build the website](#build-the-website)
- [What is in it](#what-is-in-it)
- [Upload it](#upload-it)
- [Check it](#check-it)
- [Search engines](#search-engines)
- [Update it](#update-it)
- [Go back, or switch off](#go-back-or-switch-off)
- [Running a public service](#running-a-public-service)
- [Put the project on GitHub](#put-the-project-on-github)
- [Settings on GitHub](#settings-on-github)
- [GitHub Pages](#github-pages)
- [As a file](#as-a-file)
- [Claude artifact](#claude-artifact)

## Which edition

|                  | Website                                                  | One file                                 |
| ---------------- | -------------------------------------------------------- | ---------------------------------------- |
| Made by          | `npm run site`, in `dist/site`                           | `npm run build`, `dist/interchange.html` |
| First visit      | about 200 KB, then each engine when it is needed         | about 11 MB, once                        |
| Search engines   | title, description, questions, site map, sharing picture | the text only                            |
| Without internet | after the first visit; all parts at once with one button | always                                   |
| On a phone       | can be installed like an app                             | can be saved                             |
| Policy           | sent by the server and repeated in the page              | in the page                              |

Both come from the same source and convert in the same way. For a public website, take the first. It offers the second as a download.

## Build the website

You need [Node.js](https://nodejs.org) 22 or newer, on your own computer, not on the server.

```sh
npm ci
npm run site -- https://convert.example.org
```

The address may also be a folder, such as `https://example.org/convert/`. Without an address everything works too, except the site map, the canonical link and the sharing picture. It can be given later, also in a copy that somebody else has built:

```sh
node dist/site/set-address.mjs https://convert.example.org
```

## What is in it

```text
dist/site/
  START-HERE.md            the steps in short
  set-address.mjs          fills in the address
  public/                  everything that has to be uploaded
    index.html             the page, with all its text in it
    assets/                the code and the font, each with a checksum in its name
    engines/               the 22 engines, loaded one by one when needed
    interchange.html       the one-file edition, as a download
    sw.js                  keeps the page on the device
    manifest.webmanifest   name and icons for installing
    robots.txt, sitemap.xml, 404.html, share.png, icons
    .htaccess, _headers    settings for Apache, and for Netlify and Cloudflare Pages
    *.br, *.gz             packed copies, for servers that send them
  server/                  nginx.conf, Caddyfile, Dockerfile, compose.yaml
```

Plain files, nothing else: no database, no PHP, no Node.js on the server, no secret, no key.

## Upload it

**Shared hosting (cPanel, Plesk), Apache.** Upload the contents of `public` into the folder of the website, often `public_html`. Switch on “Show hidden files” in the FTP program, because `.htaccess` has to come along: it sends the security headers, the right caching and the packed copies, and leads visitors to HTTPS.

**nginx.** Copy `public` to `/var/www/interchange` and `server/nginx.conf` to `/etc/nginx/conf.d/interchange.conf`. Put your domain where the two arrows are. Then:

```sh
nginx -t && systemctl reload nginx
certbot --nginx -d convert.example.org
```

**Caddy.** Copy `public` to `/var/www/interchange`, put your domain into `server/Caddyfile`, and reload. Caddy gets the certificate by itself.

**Docker**, in `dist/site`:

```sh
docker compose --file server/compose.yaml up --detach
```

The website is then at port 8080 without HTTPS, so a proxy has to stand in front of it. The container runs without root rights and cannot write anything.

**Netlify, Cloudflare Pages.** Choose `public` as the folder to publish. They read `_headers`.

**In a folder of a website.** Works with all of them. Give the whole address to `set-address.mjs`, and add the lines of `robots.txt` to the one at the top of the domain.

## Check it

1. Open the website with `https://` and convert each of the four samples.
2. Press F12, “Console”: there must be no message in red.
3. Switch off the internet and reload: the page must still open.
4. Look at the headers with [securityheaders.com](https://securityheaders.com) or [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory).
5. Run Lighthouse in Chrome (F12, “Lighthouse”). On a local nginx, version 1.2.0 had 100 in all categories.

If the page stays without life, the usual reasons are:

| What you see                                            | Why                                                                                                                                          |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| “The converter did not start”                           | The folder `assets` is missing, or something on the way changed the page. Cloudflare’s “Rocket Loader” and “Auto Minify” do. Switch them off |
| “A part that this conversion needs could not be loaded” | The folder `engines` is missing, or the server does not send files ending in `.bin`                                                          |
| Strange signs instead of the page                       | The server sends a `.br` or `.gz` file without saying so. Delete those copies; they only save time                                           |
| No offline use                                          | No HTTPS, or `sw.js` is missing                                                                                                              |

**Do not add statistics or advertising scripts.** The policy blocks them, and they would break the promise that the page makes. The access log of the server already tells how many people come.

## Search engines

The page is made for them: one address, all text in the HTML, a title and description of the right length, headings in order, structured data ([WebApplication and FAQPage](https://schema.org)), a sharing picture, and a fast start. What remains for you:

1. Add the website to [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters), and hand in `sitemap.xml`.
2. Link to it from places where people need it: your other websites, the GitHub page, forums.
3. After some weeks, look in Search Console at the words people searched for, and answer them in the questions on the page (`src/page.html`). The structured data follows by itself.

Nobody can promise a place in the results. “PDF to Word” is a word that large companies fight for; “Markdown with pictures to PDF” or “file converter without upload” are better chances.

## Update it

```sh
git pull
npm ci
npm run site -- https://convert.example.org
```

Upload in this order, so that nobody gets a page whose parts are not there yet:

1. `assets` and `engines`
2. everything else
3. `index.html` (with its packed copies) and `sw.js` last

**Leave old files in `engines` for a few days.** Somebody who has had the page open since yesterday still needs them. If one is gone, the page says “The page has been updated since you opened it” and asks to reload.

Visitors get the new version at their next visit. There is no cache to clear.

## Go back, or switch off

- **Back to the version before:** upload its files in the same order. Keep the ZIP of each release.
- **Get rid of the copies on people’s devices**, should that ever be necessary: replace `sw.js` with this and leave it there for some months.

  ```js
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', async () => {
    for (const name of await caches.keys()) await caches.delete(name);
    await self.registration.unregister();
  });
  ```

## Running a public service

Your server only sends files. It never receives one, so there is nothing to delete, leak or hand over. Still yours to settle, and no legal advice:

- **Who runs it.** Some countries ask for a name and an address on every website, such as the Impressum in Germany. Add it to the footer in `src/page.html`.
- **Access logs.** Servers note internet addresses. The page says so under “Privacy”. Keep the logs short, and change the sentence if you do more than that.
- **Cost.** A first visit with a conversion takes about 1 to 3 MB; after that the copy on the device is used. 10,000 new visitors a month are some 10 to 30 GB.
- **Attacks.** There is nothing to log in to and nothing to write to. Against floods, put a CDN such as Cloudflare in front.
- **Help.** Give people a place to report problems, such as the issues on GitHub, and link to it in the footer.

## Put the project on GitHub

You need an empty repository. On GitHub choose “New repository”, give it a name, and **do not** add a README, a licence or a `.gitignore` there, because the project brings its own files.

**With GitHub Desktop**, without the command line:

1. Unpack the project into a folder.
2. In [GitHub Desktop](https://desktop.github.com) choose File, “Add local repository”, and select the folder. It offers to create a repository there. Accept that. Leave the box for a README empty and `.gitignore` and licence at “None”, because it would otherwise replace files of the project.
3. Check that “main” is the name of the branch, then “Publish repository”. Decide there whether it is private.

**With the command line:**

```sh
cd interchange
git init --initial-branch=main
git add --all
git commit -m "Interchange 1.2.0"
git remote add origin ADDRESS-OF-THE-REPOSITORY
git push --set-upstream origin main
```

**Not recommended: dragging the files onto the website.** GitHub takes 100 files at a time there, and files and folders whose names begin with a dot, such as `.github` and `.gitattributes`, are easily left behind. Without them the checks do not run, and line ends may change.

`node_modules` is not part of the project, and `.gitignore` keeps it out.

The largest file is the page, with about 11 MB. GitHub warns from 50 MB on. Committing every build is no problem: Git stores the differences, so most builds add a few kilobytes to the history, and only a new version of a large engine adds megabytes.

## Settings on GitHub

All are under “Settings” of the repository. None is required for the page to work.

| Where             | What                                                                 | Why                                                                                                |
| ----------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Rulesets          | For `main`: require a pull request, and the checks of “Test” to pass | Nothing broken gets in                                                                             |
| Advanced Security | Enable “Private vulnerability reporting”                             | People can report weaknesses without telling the world. [SECURITY.md](../SECURITY.md) refers to it |
| Advanced Security | Enable “Dependabot alerts”                                           | You hear about weaknesses in the libraries                                                         |
| Pages             | Source: “GitHub Actions”                                             | The page gets a website, see below                                                                 |
| Actions, General  | Allow the actions made by GitHub                                     | The checks use no others                                                                           |

On a free account, rulesets and Pages only work for public repositories. Private vulnerability reporting exists only for public ones.

## GitHub Pages

1. Settings, Pages, Source: “GitHub Actions”.
2. Actions, “Website”, “Run workflow”.

After a minute the website is at `https://NAME.github.io/REPOSITORY/`, with its address filled in. From then on, every release updates it. If Pages is switched off, the workflow says so and does nothing.

GitHub cannot send security headers of your own. The page brings its policy along, so files are protected all the same. Only the protection against being shown inside another website is missing there.

## As a file

Send `interchange.html`, or offer it as a download. People open it in their browser, with or without the internet. Some mail programs refuse HTML attachments; put it into a ZIP then.

An old copy does not know that there is a new version. The version is at the foot of the page.

## Claude artifact

The page can also be published as an artifact in [Claude](https://claude.ai). Ask Claude to publish or update it with the file `dist/interchange.html`. It differs from the other ways in a few points:

- The page must stay below 16 MiB. The build fails when it does not.
- Saving goes through the viewer, which has to be allowed to download files. Types that it does not know travel in a ZIP.
- The viewer has a content policy of its own. The page notices that and leaves out its own.
- An artifact is private until you share it.

`HOSTED` in `src/70-app.js` marks the few places where the page behaves differently there.
