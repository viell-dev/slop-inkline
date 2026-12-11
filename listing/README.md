# Community directory listing

Inkline is listed at <https://community.obsidian.md/plugins/inkline>, from
`1.0.0`. The owner entered its first values on 2026-11-16
([#309](https://github.com/viell-dev/slop-inkline/issues/309)). The long
description and the screenshots here are `1.4.0`'s, for the owner to enter once
it is published. This is what the listing form in Obsidian's community directory
asks for, ready to paste and select. Submitting and updating the listing are the
owner's steps, with their sign-in, as
[#141](https://github.com/viell-dev/slop-inkline/issues/141) describes. Under
**Edit listing** in the dashboard:

| Field             | Enter                                                       |
| ----------------- | ----------------------------------------------------------- |
| Short description | The whole of [short-description.txt](short-description.txt) |
| Long description  | The whole of [long-description.txt](long-description.txt)   |
| Categories        | Drawing, Icons, Languages                                   |
| Payment type      | Free                                                        |
| Icon              | Obsidian's `pencil-line`, in the default purple             |
| Screenshots       | The five below, in this order                               |

The text is in plain files so that it pastes without line breaks. The form takes
a long description of up to 1,000 characters, and the listing's page shows it as
one paragraph, without its line breaks, so the long description is written as
one paragraph that reads the same pasted and shown
([#314](https://github.com/viell-dev/slop-inkline/issues/314)).

The owner chose one of Obsidian's own icons for the listing.
[icon.png](icon.png), made from [icon.svg](icon.svg), is kept for a custom icon,
and is not used.

| Screenshot                                     | What it shows                                                           |
| ---------------------------------------------- | ----------------------------------------------------------------------- |
| [1-reading.png](screenshots/1-reading.png)     | Symbols in a note's heading and text, at the size of each               |
| [2-drawing.png](screenshots/2-drawing.png)     | Drawing a symbol in the quick editor, over a note                       |
| [3-tracing.png](screenshots/3-tracing.png)     | Tracing a symbol in the full editor, in a tab beside a note             |
| [4-inserting.png](screenshots/4-inserting.png) | Inserting an ink by typing the insert trigger and part of a translation |
| [5-library.png](screenshots/5-library.png)     | Finding an ink in the library, and the notes that use it                |

The directory shows them small, in a row, so each shows one thing, as large as
fits. They show Inkline's default settings and Obsidian's default theme, in its
light mode but for the third.

Everything shown is synthetic: the sample vault that the guide's pictures show,
which [CONTRIBUTING.md](../CONTRIBUTING.md#tests) describes, with its invented
game and script. Wherever the game's picture shows, the note beside it or around
it says that it is an AI-generated illustration.

## What these follow

Obsidian's public documents give these limits, and `test/unit/listing.test.ts`
checks them:

- Up to five desktop screenshots of 1200 by 800 pixels, as JPEG, PNG, or WebP of
  up to 5 MB each, as
  [its guide](https://github.com/obsidianmd/obsidian-developer-docs/blob/1c26772ac13d6e9870c865936d389fdfe694e742/en/Community%20directory/Manage%20your%20plugin%20or%20theme.md#update-your-listing)
  says. Mobile screenshots are left out, as Inkline is desktop only.
- A description of at most 250 characters that ends with a period, with no
  emoji, as the
  [submission requirements](https://github.com/obsidianmd/obsidian-developer-docs/blob/1c26772ac13d6e9870c865936d389fdfe694e742/en/Community%20directory/Submission%20requirements%20for%20plugins.md#keep-plugin-descriptions-short-and-simple)
  say. The short description is the manifest's own.

The form is behind a sign-in, so two things here are informed guesses, and the
form has the last word:

- **The icon's size.** No public document gives one, so this is a 512 pixel
  square, with transparent corners. `iconSide` in the spec below changes it.
- **The number of categories.** The ones here are from the 78 the directory's
  site lists. Every comparable listing checked shows three, so the form may stop
  at three.

## Make the pictures again

The screenshots show the plugin as it was built, so make them again from the
release being listed:

```sh
OBSIDIAN_VERSIONS=latest/latest npm run test:e2e:docker -- \
  --spec test/e2e/manual/listing.e2e.ts
```

`test/e2e/manual/listing.e2e.ts` makes the sample vault, lays the window out in
the shape of the pictures, at a size for each, and fails if a screenshot does
not come out at 1200 by 800 pixels. It writes `listing-*.png` under
`test-results/e2e/screenshots/<versions>/`, to copy here into `screenshots/`
without the `listing-` prefix, and the icon, rendered from [icon.svg](icon.svg),
as `test-results/e2e/screenshots/listing-icon.png`, to copy here as `icon.png`.

Look at each picture at full size and at 300 pixels wide before copying it:
nothing is cut off, no tooltip or text cursor shows, and the caption of the
game's picture can be read.
