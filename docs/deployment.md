# Deployment

How to put the project on GitHub, and how to bring the page to the people who use it.

- [What has to be delivered](#what-has-to-be-delivered)
- [Put the project on GitHub](#put-the-project-on-github)
- [Settings on GitHub](#settings-on-github)
- [Choose a licence](#choose-a-licence)
- [GitHub Pages](#github-pages)
- [Your own web server](#your-own-web-server)
- [As a file](#as-a-file)
- [Claude artifact](#claude-artifact)

## What has to be delivered

One file: `dist/interchange.html`. It needs nothing beside it, no server software and no settings.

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
git commit -m "Interchange 1.0.0"
git remote add origin ADDRESS-OF-THE-REPOSITORY
git push --set-upstream origin main
```

**Not recommended: dragging the files onto the website.** GitHub takes 100 files at a time there, and files and folders whose names begin with a dot, such as `.github` and `.gitattributes`, are easily left behind. Without them the checks do not run, and line ends may change.

`node_modules` is not part of the project, and `.gitignore` keeps it out.

The largest file is the page, with less than 10 MB. GitHub warns from 50 MB on. Committing every build is no problem: Git stores the differences, so most builds add a few kilobytes to the history, and only a new version of a large engine adds megabytes.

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

## Choose a licence

There is no `LICENSE` file yet. That means: all rights reserved. Others may look at the code on GitHub, but not use, change or share it. Decide this before you make the repository public.

- **MIT** is short and lets everybody do nearly everything, as long as they keep the notice. It fits the project well, since most of its libraries use it.
- **Apache 2.0** does the same and adds rules about patents.
- **GPL 3.0** requires that changed versions stay open as well.
- **No licence** is right when others are not meant to use the code.

On GitHub: “Add file”, “Create new file”, name it `LICENSE`, and choose a template. Then change the last section of the [README](../README.md), and add the `license` field in `package.json`.

The choice covers the project’s own code. The libraries and fonts keep their licences, which are in `THIRD-PARTY-NOTICES.txt` and inside the page. This is information, not legal advice.

## GitHub Pages

1. Settings, Pages, Source: “GitHub Actions”.
2. Actions, “Website”, “Run workflow”.

After a minute the page is at `https://NAME.github.io/REPOSITORY/`. From then on, every release updates it. If Pages is switched off, the workflow says so and does nothing.

## Your own web server

Copy `dist/interchange.html` to the server, for example as `index.html`. Three things are worth setting:

- **Compression.** With gzip or Brotli, about 7 MB travel instead of 9.8.
- **Caching.** The page changes only with a new version. `Cache-Control: no-cache` makes browsers ask whether there is one, and costs nothing when there is not.
- **No policy that is too strict.** The page brings its own content policy. If your server sends one as well, both apply. It has to allow what the page needs:

  ```text
  default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'
  ```

  `frame-ancestors` decides who may show the page inside another one. It only works when the server sends it.

HTTPS is needed for copying to the clipboard. Everything else also works without it.

For a company: the page can lie on an internal server or a shared drive. No data leaves the computer of the person who uses it.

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
