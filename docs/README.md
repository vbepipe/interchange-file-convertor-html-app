# Documentation

## For people who use the page

- [User guide](user-guide.md): from opening the page to downloading the result, with advice for common jobs
- [Formats and settings](formats.md): every format, what it is good for, and every setting
- [Conversions](conversions.md): what each format can become
- [Troubleshooting](troubleshooting.md): messages and what to do about them

## For people who want to understand it

- [Architecture](architecture.md): how the page is built, how a conversion runs, and why. Start here.
- [Modules](modules.md): what each source file does, and what to know before changing it
- [Data models](data-models.md): the three shapes that every file is read into
- [Engines](engines.md): the libraries inside the page, how they are packed and loaded
- [Interface](interface.md): layout, colours, states, accessibility and wording
- [Decisions](decisions.md): the choices that shaped the project, with their price

## For people who change it

- [Development](development.md): setting up, daily work, and step-by-step instructions for adding formats and settings
- [Testing](testing.md): what the tests check and how to add one
- [Reference](reference.md): every shared function, made from the source
- [Contributing](../CONTRIBUTING.md): how changes get in

## For people who run it

- [Deployment](deployment.md): the website edition on a server, the project on GitHub, and every other way to bring the page to people
- [Maintenance](maintenance.md): updates, releases, known limits and ideas
- [Security and privacy](security.md): what protects people and their files
- [Scripting](scripting.md): converting files from code

- [Handoff](../HANDOFF.md): where the project stands, for the person or the AI that continues it

Three pages are made from the source by `npm run docs`: Formats, Conversions and Reference, together with the tables in Engines. `npm run check` fails when they are out of date.
