# Interchange {{VERSION}}: put the website online

Everything a server needs is in the folder `public`. It is a set of plain files: no database, no PHP, no Node.js on the server.

## Three steps

1. **Tell the website its address.** On your own computer, in this folder:

   ```sh
   node set-address.mjs https://convert.example.org
   ```

   This needs [Node.js](https://nodejs.org). It fills in what search engines and chats want to know. The converter also works without this step, but then there is no site map and no picture when somebody shares the link.

2. **Upload the contents of `public`**, not the folder itself, including the two hidden files `.htaccess` and `_headers`. In FTP programs, switch on “Show hidden files”.

3. **Open the website with `https://`** and convert one of the samples. Without HTTPS, browsers do not allow offline use and copying.

## Which file is for which server

| Server                                | What to use                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| Shared hosting, cPanel, Plesk, Apache | `public/.htaccess`, which works by itself                                           |
| nginx                                 | `server/nginx.conf`. The two places for your domain are marked with `<--`           |
| Caddy                                 | `server/Caddyfile`                                                                  |
| Docker                                | `server/Dockerfile` or `server/compose.yaml`. The website then is at port 8080      |
| Netlify, Cloudflare Pages             | `public/_headers`, which works by itself. Choose `public` as the folder             |
| GitHub Pages                          | Nothing to set. It cannot send the security headers; the page brings its own policy |

## After uploading

- Look at the address `/interchange.html`. It is the whole converter in one file, which people can download.
- Check the headers at [securityheaders.com](https://securityheaders.com) and the sharing picture with the preview of any chat.
- Add the website to [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters), and hand in `sitemap.xml` there.

## A new version

Upload the new files over the old ones, **first the folders `assets` and `engines`, and `index.html` and `sw.js` last**. Leave the old files in `engines` for a few days: people who still have the page open may need them.

More is in `docs/deployment.md` of the project. Interchange was developed by Vinayak Patel and Claude, an AI made by Anthropic. It is free under the MIT licence.
