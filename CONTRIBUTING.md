# Contributing

Thank you for helping. This page says how a change gets in. [Development](docs/development.md) explains how to make one.

## Something came out wrong

Open an issue with the form “Something came out wrong”. A small file that shows the problem is worth more than a long description. **Issues are public, so never attach private files.** Make up a file with the same problem, or describe how to make one.

Weaknesses that could harm people belong in a [private report](SECURITY.md).

## An idea

Open an issue with the form “An idea”, and describe the task behind it. For larger changes, please wait for an answer before you start, so that nobody works for nothing. [Decisions](docs/decisions.md) explains why some obvious things are not done, and [Maintenance](docs/maintenance.md#ideas) lists what would be welcome.

## A change

1. Fork the repository and make a branch.
2. Set up: `npm ci`, then `npx playwright install chromium`.
3. For a mistake, first add a test that fails.
4. Make the change. Keep it to one subject.
5. Run:

   ```sh
   npm run format
   npm run build
   npm run docs
   npm run check
   npm test
   ```

6. Say in `CHANGELOG.md`, under “Not yet released”, what people will notice.
7. Open a pull request. The checks on GitHub run the tests in three browsers.

What is looked at in a review:

- Does it work from disk, without a network, and in all three browsers?
- Does a hostile file do no harm? Everything that reads files belongs into `test/adversarial.test.mjs` too.
- Does nothing get lost without a word? New losses belong into `guidance`.
- Are changed snapshots better or equal, line by line?
- Can somebody who did not write it understand it?

## Test files

Everything in `test/fixtures` is invented and may be published. Please keep it so: no real people, companies or documents, also not in the properties of a file, where programs put the name of the author.

## Licence of contributions

The project is under the [MIT licence](LICENSE), and so is everything that is contributed to it. By opening a pull request you say that the change is yours to give, or comes from a source whose licence allows it. If you worked with an AI, please say so, and check its work as you would check your own.
