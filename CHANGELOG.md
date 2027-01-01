# Changelog

Notable changes to Inkline, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Version numbers are
plain `x.y.z` from 0.9.0 on, where an odd minor version is a pre-release and an
even one a public release; earlier pre-releases carry a suffix such as
`-alpha.N`. Each release's section is also its
[GitHub release](https://github.com/viell-dev/slop-inkline/releases)'s notes.

## Unreleased

## 1.5.0 - 2027-01-01

This is the first pre-release of the 1.5 line, an alpha of 1.6.0, the next
public release. It adds **Rectangle** and **Fill only**, draws small circles and
short sides properly with a thick brush, and keeps ink made from a picture sharp
when you move it. Features can still change until the
[goal for 1.6.0](https://github.com/viell-dev/slop-inkline/issues/783) is
agreed.

Obsidian's community plugins still offer 1.4.2. To try 1.5.0, install
`inkline-1.5.0.zip` from this release's assets, or choose version `1.5.0` in
BRAT. For an existing installation, save any open drawing and turn Inkline off
before copying only the ZIP's three plugin files, `main.js`, `manifest.json`,
and `styles.css`, into its existing folder. Keep `data.json` for your settings
and turn Inkline back on. BRAT's **latest** choice moves to 1.5.0 automatically.
To go back, use the ZIP for 1.4.2, or choose that version explicitly in BRAT.
See the [install guide][install-guide-1-5-0] for both methods.

Inks saved in 1.5.0 open in every version from 1.0.0, and drafts are stored as
in 1.4.2. The [guide to the development version][guide-1-5-0] describes the new
tools. If you try them, please say how it went in the
[test request](https://github.com/viell-dev/slop-inkline/issues/784).

[install-guide-1-5-0]: https://viell-dev.github.io/slop-inkline/install
[guide-1-5-0]: https://viell-dev.github.io/slop-inkline/next/whats-new-1.6

### Added

- **Rectangle** (R), beside **Ellipse**, draws a rectangle with sharp corners as
  you drag from one corner to the other. With **Snap** on, its corners go on the
  grid, and its sides line up with strokes drawn through the same dots. Hold
  Shift for a square, whose far corner can fall between dots unless the grid's
  cells are square. Like the other shapes, it has its own **Toggle fill** and
  **Toggle erase**. Inks with rectangles open in every version from 1.0.0
  ([#550](https://github.com/viell-dev/slop-inkline/issues/550)).
- **Fill only** (Shift+O), beside **Toggle fill**, fills a shape without its
  line. The ink ends exactly at the corners you place or the box you drag,
  whatever the brush size, so with **Snap** on a rectangle fills the cells
  between the dots, as for a checkerboard. It works with **Ellipse**,
  **Rectangle**, **Polygon**, and **Path**, to draw or to erase, and each keeps
  its own. Inks that use it open in every version from 1.0.0
  ([#533](https://github.com/viell-dev/slop-inkline/issues/533)).

### Changed

- **Polygon** and **Path** can place short sides with a thick brush. Before, a
  click anywhere within the brush's circle of the last corner or point ended the
  shape. Now only a click within a few pixels of it does, whatever the brush. A
  double-click and Enter still end the shape, and a click within the brush's
  circle of the first corner or point still closes it
  ([#542](https://github.com/viell-dev/slop-inkline/issues/542)).
- Checking a large base layer when opening an ink uses less memory.
- The **Threshold** preview responds faster on large pictures.
- **Apply** in **Make ink** is faster when the drawing has no eraser strokes.
- Saving can leave out eraser strokes that are nowhere near any ink, which makes
  some ink files smaller. The image stays the same, and ink above or below it
  can still be brought into view with **Move**
  ([#747](https://github.com/viell-dev/slop-inkline/issues/747)).
- New freehand eraser strokes take less room in an ink. Their edge can lie up to
  half a drawing pixel from where the brush went
  ([#748](https://github.com/viell-dev/slop-inkline/issues/748)).

### Fixed

- In Obsidian 1.16, **Edit ink** is first again in the **More options** menu of
  an ink open as a picture. It had moved to the bottom.
- Clicking or tabbing into **Size** selects the brush width. Press Enter to
  apply the width and return to drawing.
- When the first save of a new ink made its file but was interrupted, saving the
  restored draft could replace that file without asking, even if your notes used
  it more than once. Now Inkline asks **Change … everywhere?** first if the
  drawing differs from the file's. **Keep editing** leaves the file and your
  notes as they are, and keeps your unsaved work
  ([#761](https://github.com/viell-dev/slop-inkline/issues/761)).
- If you drew while **Save** waited and the ink's file changed meanwhile, the
  save could start again and replace an ink used more than once without asking.
  Now it asks first
  ([#761](https://github.com/viell-dev/slop-inkline/issues/761)).
- When you restore a draft in a note and its interrupted save had made a file,
  the empty name field now says that it keeps that file's name, rather than
  taking the next number.
- A small unfilled circle or oval drawn with **Ellipse** keeps its hole. Before,
  the hole came out too small, misshapen, or closed when the shape was less than
  about twice the brush width across. The outside is also even now, filled or
  not. Before, it was up to a pixel too small all round except where the drag
  started. An oval can still be drawn the old way if it is narrower than the
  brush, or very flat: more than eight times as long as it is wide. Ellipses in
  saved inks stay as they are. To open up a closed ring, draw it again. Inks
  with the new ellipses open in every version from 1.0.0
  ([#527](https://github.com/viell-dev/slop-inkline/issues/527)).
- Moving ink made from a picture by part of a pixel, as **Snap** can, no longer
  damages it when you save after each move. Before, its edges grew soft, and
  some note fonts made it lose a little of one side or drift each time
  ([#752](https://github.com/viell-dev/slop-inkline/issues/752)).

## 1.4.2 - 2026-12-13

This patch adds **Next** to the full editor. Inks saved in 1.4.2 still open in
1.4.0 and 1.4.1.

**To update**, use **Settings → Community plugins** in Obsidian. To update by
hand, save open drawings and turn Inkline off. Extract `inkline-1.4.2.zip` from
this release's assets outside your vault. Copy only `main.js`, `manifest.json`,
and `styles.css` from its `inkline/` folder into your existing plugin folder,
keeping `data.json`. Turn Inkline back on. See the
[update instructions](https://viell-dev.github.io/slop-inkline/install#update).

### Added

- The full editor has **Next** (Ctrl+Shift+Enter, or Cmd+Shift+Enter on macOS).
  It saves the ink and starts a blank one in the same tab, in the same folder,
  with the same tools. It inserts nothing. Like **Save**, it asks **Change …
  everywhere?** at the first save of a drawing change in that editor when the
  ink is used more than once.

## 1.4.1 - 2026-12-12

This patch fixes how Inkline converts and saves pictures. Inks saved in 1.4.1
still open in 1.4.0.

**To update**, use **Settings → Community plugins** in Obsidian. To update by
hand, save open drawings and turn Inkline off. Extract `inkline-1.4.1.zip` from
this release's assets outside your vault. Copy only `main.js`, `manifest.json`,
and `styles.css` from its `inkline/` folder into your existing plugin folder,
keeping `data.json`. Turn Inkline back on. See the
[update instructions](https://viell-dev.github.io/slop-inkline/install#update).

### Fixed

- After **Make ink**, the file used to keep marks you erased, parts of the
  picture outside the saved image, and detail finer than the image's pixels.
  Other programs could read those details. Now Inkline saves only what shows of
  the picture. This also applies to pictures opened as inks. To remove those
  details from an older ink, open it in the editor and select **Save**. Updating
  alone leaves existing files untouched. The file can still contain erased or
  hidden pen strokes
  ([#741](https://github.com/viell-dev/slop-inkline/issues/741),
  [#742](https://github.com/viell-dev/slop-inkline/issues/742)).
- Earlier eraser strokes no longer cut holes in the new ink when you use **Make
  ink**. If they cross it, **Apply** joins the strokes through the last such
  eraser stroke into the picture, within the drawing area's height. **Undo**
  brings those strokes back
  ([#744](https://github.com/viell-dev/slop-inkline/issues/744)).

## 1.4.0 - 2026-12-11

Draw inks ahead of time in a full editor tab beside your notes, or draw and
insert as you write in the quick editor. In both editors, you draw a **symbol**
and save it as an **ink**, the `.ink.png` file you can reuse in any note.

**To update,** use **Settings → Community plugins** in Obsidian. To update by
hand, save any open drawing and turn Inkline off. Extract `inkline-1.4.0.zip`
from this release's assets outside your vault. Copy only `main.js`,
`manifest.json`, and `styles.css` from its `inkline/` folder into your vault's
existing Inkline plugin folder, keeping `data.json`. Turn Inkline back on. See
[Update in the install guide][update-1-4].

**Your inks, drafts, saved settings, and custom command hotkeys carry over.**
The file format and draft storage stay compatible with 1.2.0. Saved brush sizes
S, M, L, and XL become 6, 12, 18, and 24. If you've never saved your settings,
the editor starts with an 11-pixel brush and **Icons only** buttons.

**To go back to 1.2.0,** save and close full editor tabs before switching.
**Recover drafts** in 1.2.0 can open a draft started without a note as a new
ink. 1.2.0 uses the old brush size and falls back to 100% if **Ink size** is
above 200%. If you change a setting in 1.2.0, it saves those values and drops
the newer settings, including the numbered brush width.

### Added

- **Create new ink**, the ribbon pencil, and a folder's **New ink** open the
  full editor by default. You can keep several tabs open. **Save** keeps the tab
  open and saves the ink for later insertion. Closing a tab keeps unsaved work
  as a draft. Tabs still open when you quit Obsidian return at startup.
  **Default editor mode** chooses which editor these actions and **Edit ink**
  open. Commands that name an editor open that one
  ([#559](https://github.com/viell-dev/slop-inkline/issues/559),
  [#585](https://github.com/viell-dev/slop-inkline/issues/585),
  [#586](https://github.com/viell-dev/slop-inkline/issues/586)).
- The insert trigger offers to draw a new ink when you type a valid single-word
  name that no ink has. It opens the quick editor with the name filled in and
  inserts the ink on the first save
  ([#543](https://github.com/viell-dev/slop-inkline/issues/543)).
- **Move** drags or nudges the whole drawing. With **Grid** and **Snap** on,
  **Move** and **Move picture** step by grid cells. Otherwise they step by
  drawing pixels ([#590](https://github.com/viell-dev/slop-inkline/issues/590),
  [#642](https://github.com/viell-dev/slop-inkline/issues/642),
  [#658](https://github.com/viell-dev/slop-inkline/issues/658)).

### Changed

- **Insert symbol** is now **Create and insert ink** and still opens the quick
  editor to insert on the first save. **Insert existing symbol**, **Edit
  symbol**, and **Show symbol library** are now **Insert existing ink**, **Edit
  ink**, and **Show ink library**
  ([#586](https://github.com/viell-dev/slop-inkline/issues/586),
  [#587](https://github.com/viell-dev/slop-inkline/issues/587)).
- Double-click an ink in a note for the quick editor. Hold Ctrl (Cmd on macOS)
  and double-click for the full editor. In the file explorer, a click opens the
  full editor and Ctrl/Cmd+click still opens the picture. **Edit ink** comes
  first in an ink's menu. If the ink is already open for editing, its editor
  comes forward ([#559](https://github.com/viell-dev/slop-inkline/issues/559),
  [#589](https://github.com/viell-dev/slop-inkline/issues/589),
  [#676](https://github.com/viell-dev/slop-inkline/issues/676)).
- **Draw** is now D, **Path** P, **Polygon** L, **Copy from** C, and **Trace**
  T. Use G for **Grid**, Shift+G for **Guides**, F for **Flat ends**, and
  Shift+F for **Fit**. Minus and plus or the brackets step through brush widths.
  Ctrl/Cmd+Delete or Ctrl/Cmd+Backspace clears the drawing. **Help** lists the
  shortcuts for your keyboard
  ([#554](https://github.com/viell-dev/slop-inkline/issues/554),
  [#673](https://github.com/viell-dev/slop-inkline/issues/673)).
- Tools sit beside the drawing area, with controls for the selected tool above
  it. Each shape has its own **Toggle erase** and **Toggle fill**. **Snap** (S)
  places points on the visible grid. Hold Shift to draw a straight line or a
  circle. Wide drawings scroll with **Zoom** on or off
  ([#552](https://github.com/viell-dev/slop-inkline/issues/552),
  [#553](https://github.com/viell-dev/slop-inkline/issues/553),
  [#704](https://github.com/viell-dev/slop-inkline/issues/704)).
- The **Inks** library has cards and pinned filters. **Details** takes the place
  of **Quick edit**. Lists line up their previews in one column. Insert and copy
  lists can match pieces of names, readings, and translations in any order.
  Press Tab or Enter to choose an ink
  ([#582](https://github.com/viell-dev/slop-inkline/issues/582),
  [#583](https://github.com/viell-dev/slop-inkline/issues/583),
  [#644](https://github.com/viell-dev/slop-inkline/issues/644),
  [#657](https://github.com/viell-dev/slop-inkline/issues/657)).
- Settings are grouped by task. **Symbol folder** and **Symbol size** are now
  **Ink folder** and **Ink size**. **Ink size** goes up to 400%. **Shared brush
  size** is on by default, so Draw, Erase, and shapes use one width
  ([#574](https://github.com/viell-dev/slop-inkline/issues/574),
  [#588](https://github.com/viell-dev/slop-inkline/issues/588),
  [#555](https://github.com/viell-dev/slop-inkline/issues/555),
  [#605](https://github.com/viell-dev/slop-inkline/issues/605)).

### Fixed

- The cursor returns after a newly inserted ink so you can keep typing. Inks
  inserted from the library into a table cell survive a quick click into another
  cell. New paths and strokes drawn with Shift have cleaner corners. Ink follows
  the pointer more closely when Obsidian is zoomed
  ([#561](https://github.com/viell-dev/slop-inkline/issues/561),
  [#616](https://github.com/viell-dev/slop-inkline/issues/616),
  [#643](https://github.com/viell-dev/slop-inkline/issues/643),
  [#647](https://github.com/viell-dev/slop-inkline/issues/647),
  [#602](https://github.com/viell-dev/slop-inkline/issues/602)).

See [What's new in 1.4][guide-1-4] for the guide to these changes. The 1.3.0
through 1.3.7 sections of the [changelog][changes-1-3] give the full pre-release
history.

[update-1-4]: https://viell-dev.github.io/slop-inkline/install#update
[guide-1-4]: https://viell-dev.github.io/slop-inkline/whats-new-1.4
[changes-1-3]: https://github.com/viell-dev/slop-inkline/blob/main/CHANGELOG.md

## 1.3.7 - 2026-12-11

This is the release candidate of 1.4.0, the next public release: unless
something turns up, 1.4.0 is this build with a new version number. It has the
last change to the quick editor, clearer text throughout, and tidier code.

Obsidian's community plugins still offer 1.2.0. To try 1.3.7, install
`inkline-1.3.7.zip` from this release's assets, or choose version `1.3.7` in
BRAT. For an existing installation, save any open drawing and turn Inkline off
before copying only the ZIP's three plugin files, `main.js`, `manifest.json`,
and `styles.css`, into its existing folder. Keep `data.json` for your settings
and turn Inkline back on. BRAT's **latest** choice moves to 1.3.7 automatically.
To go back, use the ZIP for 1.3.6 or 1.2.0, or choose that version explicitly in
BRAT. Save and close any full editor tabs before returning to 1.2.0. See the
[install guide][install-guide-1-3-7] for both methods.

Inks and drafts are stored as in 1.3.6. The [owner's last read of the guide and
the plugin's text][owner-review-1-3-7] is what 1.4.0 waits for.

[owner-review-1-3-7]: https://github.com/viell-dev/slop-inkline/issues/735
[install-guide-1-3-7]: https://viell-dev.github.io/slop-inkline/install

### Changed

- With **Zoom** on, the quick editor's drawing area is up to 1536 pixels wide
  rather than 768, so it shows as much of the drawing as without **Zoom** where
  the window has room for it
  ([#713](https://github.com/viell-dev/slop-inkline/issues/713)).

### Fixed

- Corrected editor Help, tooltips, and settings descriptions, clarified how to
  recover from tracing and insertion errors, and checked the user guide against
  the 1.4.0 interface
  ([#715](https://github.com/viell-dev/slop-inkline/issues/715)).

## 1.3.6 - 2026-12-10

This is the seventh alpha of 1.4.0, the next public release. The drawing area is
larger, and its height no longer changes with the editor's width. A wide drawing
now scrolls instead of shrinking, and the quick editor no longer spans a wide
screen. Those come from the [owner's test of 1.3.5][owner-answers-1-3-5]. The
task-based guide is in too.

Obsidian's community plugins still offer 1.2.0. To try 1.3.6, install
`inkline-1.3.6.zip` from this release's assets, or choose version `1.3.6` in
BRAT. For an existing installation, save any open drawing and turn Inkline off
before copying only the ZIP's three plugin files, `main.js`, `manifest.json`,
and `styles.css`, into its existing folder. Keep `data.json` for your settings
and turn Inkline back on. BRAT's **latest** choice moves to 1.3.6 automatically.
To go back, use the ZIP for 1.3.5 or 1.2.0, or choose that version explicitly in
BRAT. Save and close any full editor tabs before returning to 1.2.0. See the
[install guide][install-guide-1-3-6] for both methods.

Inks and drafts are stored as in 1.3.5. The [test of this
release][owner-testing-1-3-6] is open for feedback.

[owner-answers-1-3-5]: https://github.com/viell-dev/slop-inkline/issues/691
[owner-testing-1-3-6]: https://github.com/viell-dev/slop-inkline/issues/711
[install-guide-1-3-6]: https://viell-dev.github.io/slop-inkline/install

### Changed

- The drawing area is 288 pixels tall, or 576 with **Zoom**, half as tall again
  as in 1.3.5. A window or pane too short for that shrinks it, to 192 at least,
  or 384 with **Zoom**; below that, the editor scrolls. Its height no longer
  depends on the editor's width or the drawing's
  ([#706](https://github.com/viell-dev/slop-inkline/issues/706)).
- A drawing wider than the drawing area no longer shrinks to fit. It opens on
  its middle, and the wheel, the scroll bar, and the left and right arrow keys
  move along it, with **Zoom** on or off. **Fit** centers the drawing. In an
  editor that scrolls, the wheel scrolls the editor; hold Shift to move along
  the drawing ([#704](https://github.com/viell-dev/slop-inkline/issues/704)).
- The quick editor is only as wide as a drawing area of 768 pixels needs, rather
  than most of a wide window
  ([#700](https://github.com/viell-dev/slop-inkline/issues/700)).
- Deleting an ink, or the folder it's in, closes its full editor, in whichever
  window or tab group it is. Unsaved changes are kept as a draft, with a notice
  that says how to get them back. A file that a sync tool deletes and puts back
  at once keeps its editor open
  ([#702](https://github.com/viell-dev/slop-inkline/issues/702)).
- **Readings and translations** has an icon and follows **Editor buttons** as
  the other buttons do, so it shows only its icon by default. It looks pressed
  while its fields are open. Where its whole text would be wider than the ink's
  name field, the text is **Readings…**
  ([#695](https://github.com/viell-dev/slop-inkline/issues/695)).
- The user guide walks through drawing and inserting as you write or creating
  inks ahead of time. The shared drawing and tracing tasks have their own pages,
  with controls, shortcuts, settings, and search rules in the reference.

### Fixed

- A double-click on a symbol in a Live Preview callout opens the quick editor,
  as it does elsewhere. The callout turned into text on the first click, so the
  second missed the symbol
  ([#694](https://github.com/viell-dev/slop-inkline/issues/694)).
- A draft kept after an ink's file changed on disk restores its own base layer,
  such as ink made from a picture. It took the changed file's base layer, or
  none ([#705](https://github.com/viell-dev/slop-inkline/pull/705)).

## 1.3.5 - 2026-12-10

This is the sixth alpha of 1.4.0, the next public release. The drawing area
always takes the editor's full width, at the height of one ink, or two with
**Zoom**. That is what the [owner's test of 1.3.4][owner-testing-1-3-5] asked
for, and the rest of 1.3.4 was approved. The task-based guide is still to come.

Obsidian's community plugins still offer 1.2.0. To try 1.3.5, install
`inkline-1.3.5.zip` from this release's assets, or choose version `1.3.5` in
BRAT. For an existing installation, save any open drawing and turn Inkline off
before copying only the ZIP's three plugin files, `main.js`, `manifest.json`,
and `styles.css`, into its existing folder. Keep `data.json` for your settings
and turn Inkline back on. BRAT's **latest** choice moves to 1.3.5 automatically.
To go back, use the ZIP for 1.3.4 or 1.2.0, or choose that version explicitly in
BRAT. Save and close any full editor tabs before returning to 1.2.0. See the
[install guide][install-guide-1-3-5] for both methods.

Inks and drafts are stored as in 1.3.4.

[owner-testing-1-3-5]: https://github.com/viell-dev/slop-inkline/issues/686
[install-guide-1-3-5]: https://viell-dev.github.io/slop-inkline/install

### Changed

- The drawing area uses the editor's full width. It is at most as tall as one
  ink, 192 pixels, or two with **Zoom**, where it used to be a third as tall as
  it was wide. On a big screen, the drawing is smaller than in 1.3.4, and there
  is more room to each side of it. In a short window or pane the drawing is
  smaller still, but the area stays as wide. If a narrower editor would no
  longer show the drawing, the drawing moves to the middle
  ([#687](https://github.com/viell-dev/slop-inkline/issues/687)).
- **Make ink** still turns what the drawing area shows of a picture into ink. In
  a wide editor, that is now more of the picture. If it holds several symbols,
  crop it to the one you want first, or erase the others afterward
  ([#687](https://github.com/viell-dev/slop-inkline/issues/687)).

### Fixed

- In a narrow window, starting a stroke while the quick editor's status line
  showed a message of two lines, such as **Zoom**'s, no longer moves the drawing
  by a few pixels as you let go
  ([#689](https://github.com/viell-dev/slop-inkline/pull/689)).

## 1.3.4 - 2026-12-09

This is the fifth alpha of 1.4.0, the next public release. The full and quick
editors fit their drawing areas to shorter panes and windows. You can move a
picture with on-screen arrows, and the drawing's grid stays still during free
moves.

This build includes the follow-ups from the [owner's test of
1.3.3][owner-testing-1-3-3]: editor sizing, a steady grid with Snap off, fixes
for opening inks, a consistent **Readings and translations** label, and changes
to shortcuts and their labels. It also implements [the owner's choice for Move
picture][move-picture-1-3-4]: four arrow buttons and the same Snap rule as
**Move**. The next interface approval round and the task-based guide rewrite are
still to come. See [What's new in 1.4][alpha-1-3-4-guide] in the development
guide.

Obsidian's community plugins still offer 1.2.0. To try 1.3.4, install
`inkline-1.3.4.zip` from this release's assets, or choose version `1.3.4` in
BRAT. For an existing installation, save any open drawing and turn Inkline off
before copying only the ZIP's three plugin files, `main.js`, `manifest.json`,
and `styles.css`, into its existing folder. Keep `data.json` for your settings
and turn Inkline back on. BRAT's **latest** choice moves to 1.3.4 automatically.
To go back, use the ZIP for 1.3.3 or 1.2.0, or choose that version explicitly in
BRAT. Save and close any full editor tabs before returning to 1.2.0. See the
[install guide][install-guide-1-3-4] for both methods.

Inks use the same file format and drafts use the same storage layout. If 1.3.3
left the ribbon pencil at the top, it stays there until you drag it to the
bottom. Existing ribbon placements and visibility carry over.

[owner-testing-1-3-3]: https://github.com/viell-dev/slop-inkline/issues/671
[move-picture-1-3-4]: https://github.com/viell-dev/slop-inkline/issues/658
[alpha-1-3-4-guide]: https://viell-dev.github.io/slop-inkline/next/whats-new-1.4
[install-guide-1-3-4]: https://viell-dev.github.io/slop-inkline/install

### Added

- **Move picture** shows **Up**, **Down**, **Left**, and **Right** below Trace's
  row while it is on. The arrow keys do the same, and each button's tooltip
  names its key ([#658](https://github.com/viell-dev/slop-inkline/issues/658)).
- **Move** adds **Left** and **Right** beside **Up** and **Down**. While
  **Move** is selected, the left and right arrow keys move the drawing. With
  other tools, those keys still pan the zoomed view unless **Move picture** is
  on. A save crops across the drawing, so a move by whole pixels changes its
  position in the editor. A grid cell that includes a fraction of a pixel can
  also shift the saved ink by that fraction
  ([#658](https://github.com/viell-dev/slop-inkline/issues/658)).

### Changed

- **Move picture** uses the same step for drags, buttons, and arrow keys. With
  the grid visible and **Snap** on, each step is one grid cell (one finer cell
  in **Zoom**). Otherwise each step is one drawing pixel. Shift leaves the step
  size alone ([#658](https://github.com/viell-dev/slop-inkline/issues/658)).
- **Grid** uses G, **Guides** Shift+G, **Flat ends** F, **Fit** Shift+F, and
  **Toggle fill** Shift+B. Tooltips and **Help** show Ctrl on Windows and Linux,
  Cmd on macOS, and ↑, ↓, ←, and → for the arrow keys. The insert trigger's list
  shows ⇥ for Tab beside ↵ for Enter
  ([#673](https://github.com/viell-dev/slop-inkline/issues/673)).
- **Readings and translations** keeps its label and size when an ink has values.
  Open it to view or edit the fields
  ([#677](https://github.com/viell-dev/slop-inkline/issues/677)).
- The **Create new ink** pencil starts under Obsidian's own ribbon buttons in
  vaults that have no saved placement for it. In vaults that had it in 1.3.3,
  the saved placement and visibility carry over
  ([#676](https://github.com/viell-dev/slop-inkline/issues/676)).
- An ink's menu uses **Edit ink in full editor** for the option that opens a tab
  when your default is the quick editor. The command uses the same name
  ([#676](https://github.com/viell-dev/slop-inkline/issues/676)).

### Fixed

- Both editors fit the drawing area to their height as well as their width,
  keeping its shape and the controls' size. With the default theme and font size
  and **Readings and translations** closed, expect scrolling below about 410
  pixels of room in the full editor's tab or a window shorter than about 470
  pixels for the quick editor. If the drawing already fills the available
  height, **Zoom** widens the drawing area without enlarging the drawing
  ([#674](https://github.com/viell-dev/slop-inkline/issues/674)).
- The grid stays still when **Move** drags or steps the drawing with **Snap**
  off, including in **Zoom**. A free move can take previously snapped strokes
  off the grid. The next snapped point uses the grid you see. Saving keeps that
  alignment in the open editor. Reopening the file aligns the grid with the most
  snapped ends, even if some were placed before a move and some after. The file
  format stays the same. A draft preserves the grid's position across a restart.
  If a move changed only the grid's alignment relative to the ink, reopen that
  ink to restore the draft. The draft picker omits those drafts
  ([#675](https://github.com/viell-dev/slop-inkline/issues/675)).
- On a Swedish keyboard, Å and ¨ leave the brush width alone. Use Alt Gr+8 and
  Alt Gr+9 (Option+8 and Option+9 on macOS) to type [ and ] and step the brush
  thinner or thicker. The shortcuts for [ and ], −, +, and ? follow the sign
  typed ([#673](https://github.com/viell-dev/slop-inkline/issues/673)).
- Clicking an ink in the file explorer opens its full editor and marks the ink
  as the open file. Shift+click selects a range starting at that ink, as it does
  with a note ([#676](https://github.com/viell-dev/slop-inkline/issues/676)).
- Ctrl/Cmd+double-click opens an ink in the full editor from Live Preview
  without first selecting it. The first click leaves the cursor and the note's
  selection in place
  ([#676](https://github.com/viell-dev/slop-inkline/issues/676)).

## 1.3.3 - 2026-12-09

This is the fourth alpha of 1.4.0, the next public release. You can draw and
edit inks in tabs beside your notes, or use the quick editor to draw and insert
as you write. A ribbon button and new commands start an ink with or without a
note open. There are new ways to open a saved ink and new keys in both editors.

The [owner's test of 1.3.2][owner-testing-1-3-2] led to shorter sections in
Help, aligned header buttons, clearer settings, Tab to choose an ink, and a fix
for the grid jitter with Snap on. The choice of how the keys move a picture in
Trace still waits on [#658][move-picture-1-3-3]. The guide rewrite and approval
of the remaining interface changes are still to come. See [What's new in
1.4][alpha-1-3-3-guide] in the development guide.

Obsidian's community plugins still offer 1.2.0. To try 1.3.3, install
`inkline-1.3.3.zip` from this release's assets, or choose version `1.3.3` in
BRAT. For an existing installation, save any open drawing and turn Inkline off
before copying the ZIP's three plugin files, `main.js`, `manifest.json`, and
`styles.css`, into its folder. Keep `data.json` for your settings and turn
Inkline back on. BRAT's **latest** choice moves to 1.3.3 automatically. To go
back, use the ZIP for 1.3.2 or 1.2.0, or choose that version explicitly in BRAT.
See the [install guide][install-guide-1-3-3] for both methods.

Inks still use the same file format, and drafts keep the layout used since
0.9.2. If you go back a version with an unsaved draft started without a note,
**Recover drafts** treats it as a draft from a missing note and lets you open it
as a new ink.

[owner-testing-1-3-2]: https://github.com/viell-dev/slop-inkline/issues/652
[move-picture-1-3-3]: https://github.com/viell-dev/slop-inkline/issues/658
[alpha-1-3-3-guide]: https://viell-dev.github.io/slop-inkline/next/whats-new-1.4
[install-guide-1-3-3]: https://viell-dev.github.io/slop-inkline/install

### Added

- The full editor opens an ink in a tab of its own
  ([#559](https://github.com/viell-dev/slop-inkline/issues/559)). It sizes the
  drawing to its pane, can sit in a split beside your notes or in a popout
  window, and several can be open at once, each with its own drawing, Undo, and
  keys, which work while its tab is active. **Save** keeps it open, and it never
  inserts the ink in a note. Its tab closes as other tabs do, keeping unsaved
  changes as a draft, which opening the ink again offers back and **Recover
  drafts** lists. Tabs open when Obsidian closes open again at startup, going on
  with their drafts, or asking first if the ink's drawing changed meanwhile.
- **Default editor mode**, under **Editor** in the settings, chooses whether
  **Edit ink** from an ink's menu, the library, or the command opens the full
  editor in a tab or the quick editor in a dialog. The full editor is the
  default. Double-clicking an ink in a note goes to the quick editor. **Create
  and insert ink** and a new ink from the insert trigger also use the quick
  editor and insert on the first save.
- **Create new ink** (`create-symbol`) opens a new ink in the editor that
  **Default editor mode** chooses and saves it without inserting it anywhere, to
  draw inks ahead of time
  ([#586](https://github.com/viell-dev/slop-inkline/issues/586)). It is offered
  with or without a note open. A new ink goes in the **Ink folder** when one is
  set, and otherwise where Obsidian puts a new attachment of the file active
  when the editor opened, or of a note in the vault's top folder when none is.
  Until its first save, closing its tab keeps the drawing as a draft, which
  **Recover drafts** lists and the next new ink started there offers back.
- **Create new ink in full editor** (`create-symbol-in-tab`), **Create new ink
  in quick editor** (`create-symbol-in-modal`), **Edit ink in full editor**
  (`edit-symbol-at-cursor-in-tab`), and **Edit ink in quick editor**
  (`edit-symbol-at-cursor-in-modal`) open the editor they name, whatever
  **Default editor mode** says, each to take a hotkey of its own.
- A pencil button in Obsidian's ribbon, **Create new ink**, does what the
  command of that name does, and **New ink** in a folder's menu in the file
  explorer opens a new ink saved in that folder, whatever the **Ink folder**
  setting says ([#585](https://github.com/viell-dev/slop-inkline/issues/585)). A
  new ink's first save from either, or from the **Create new ink** commands,
  says in a notice which folder it went in. Obsidian places the button; drag it
  to move it, or right-click the ribbon to hide it.
- More ways to open an ink
  ([#589](https://github.com/viell-dev/slop-inkline/issues/589)). A click on an
  ink in the file explorer opens it in the full editor, as a click on a note
  opens the note; Ctrl or Cmd with the click, or the file's menu, still opens it
  as a picture. Ctrl/Cmd+double-click on an ink in a note opens it in the full
  editor in a new tab, leaving the note where it is. When **Default editor
  mode** is the quick editor, an ink's menu also offers **Edit ink in new tab**.
- Tab chooses the highlighted ink, as Enter does, in the insert trigger's list,
  **Insert existing ink**, and **Copy from**
  ([#657](https://github.com/viell-dev/slop-inkline/issues/657)). Tab still
  indents in a note when no list is open, and Shift+Tab keeps its existing
  behavior.

### Changed

- **Create and insert ink** keeps the ID and hotkey of the earlier **Insert
  symbol** command (`insert-symbol`). It opens the quick editor from a note in
  editing view and inserts at the cursor on the first save
  ([#586](https://github.com/viell-dev/slop-inkline/issues/586)).
- The editor's keys are redesigned to use one key per tool or action, mnemonic
  where possible, and the same in the quick editor and the full editor
  ([#554](https://github.com/viell-dev/slop-inkline/issues/554)). **Draw** moves
  from P to D, **Polygon** from Y to L, **Path** from A to P, **Flat ends** from
  T to Shift+F, and **Copy from** from V to C. **Move** is now V, **Trace** T,
  **Toggle erase** Shift+E, and **Help** ?. − and + (or [ and ]) step the brush
  a width thinner or thicker on the numbered scale, in place of 1 to 4. In
  Trace, − and + scale the picture. **Clear** takes Mod+Delete or Mod+Backspace.
  Delete and Backspace alone take back the last corner or point of a shape being
  placed. Letter shortcuts also work on layouts that type another alphabet. Help
  and the keyboard reference list them all.
- Opening an ink that an editor has open already brings that editor forward,
  with its drawing and Undo history, rather than opening it again.
- **Edit ink** comes first in an ink's menu, with a divider under it, rather
  than after Obsidian's items and other plugins'
  ([#589](https://github.com/viell-dev/slop-inkline/issues/589)).
- The quick editor is as wide as Obsidian lets a dialog be, rather than at most
  960 pixels, and **Zoom** grows as tall as the editor has room for without
  scrolling, rather than at most a little over half the window.
- In the quick editor, **Help**, the close button, **Save**, and **Next** now
  line up as a two-by-two grid of equal square buttons with even gaps across and
  down when **Editor buttons** is **Icons only**
  ([#655](https://github.com/viell-dev/slop-inkline/issues/655)). When **Save**
  or **Next** shows its name, the two rows still align on the right edge. When
  editing an existing ink without **Next**, **Save** stays under the close
  button's column.
- The settings tab opens with a note linking to the online guide and a
  **General** heading over **Insert trigger** and **Ink folder**
  ([#656](https://github.com/viell-dev/slop-inkline/issues/656)). **Ink size**,
  **Brush size**, and **Grid size** state their defaults in their descriptions;
  **Brush size**'s description states that its width is in pixels in the editor,
  its dropdown shows plain numbers, and **Grid size** drops its separate link to
  the guide.
- The editor's Help groups tools by task, lists their keyboard shortcuts beside
  them, and links to the Inkline guide
  ([#653](https://github.com/viell-dev/slop-inkline/issues/653)).

### Fixed

- The grid stays visibly still while **Move** drags the drawing across with
  **Snap** on, in Zoom too
  ([#654](https://github.com/viell-dev/slop-inkline/issues/654)). The grid's
  columns follow the drawing so that snapped points stay on them. **Move** now
  shifts the columns by exactly whole cells, so each lands on another column.
  That can move the ink by part of a pixel in the saved image. With Snap off,
  the drawing still moves by whole pixels, and the dots with it.

## 1.3.2 - 2026-12-08

This is the third alpha of 1.4.0, the next public release. You can find an ink
by typing pieces of its name, readings, or translations in any order. Settings
are grouped, the editor and narrow library have layout refinements, and Move
uses the same grid rule for dragging and stepping. Try drawing a new Path corner
or a turn between two straight parts with Shift in Draw to see how the ink meets
at the corner.

This build includes the changes requested in [#639's test of
1.3.1][owner-testing-1-3-1]. The redesign is still in progress
([#584](https://github.com/viell-dev/slop-inkline/issues/584)). The full editor
in its own tab and the related keyboard shortcuts and ways to open it are still
to come. See [What's new in 1.4][alpha-1-3-2-guide] in the development guide.

Obsidian's community plugins still offer 1.2.0. To try 1.3.2, install
`inkline-1.3.2.zip` from this release's assets, or choose version `1.3.2` in
BRAT. For an existing installation, save any open drawing and turn Inkline off
before copying the ZIP's three plugin files, `main.js`, `manifest.json`, and
`styles.css`, into its folder. Keep `data.json` for your settings and turn
Inkline back on. BRAT's **latest** choice moves to 1.3.2 automatically. To go
back, use the ZIP for 1.3.1 or 1.2.0, or choose that version explicitly in BRAT.
See the [install guide][install-guide-1-3-2] for both methods.

The file format and draft layout are unchanged. Inks saved in 1.3.2 also open in
earlier 1.x releases, and drafts keep the layout used since 0.9.2.

[owner-testing-1-3-1]: https://github.com/viell-dev/slop-inkline/issues/639
[alpha-1-3-2-guide]: https://viell-dev.github.io/slop-inkline/next/whats-new-1.4
[install-guide-1-3-2]: https://viell-dev.github.io/slop-inkline/install

### Added

- The insert trigger's list, **Insert existing ink**, and **Copy from** find an
  ink by pieces of its name, readings, and translations typed in any order
  ([#644](https://github.com/viell-dev/slop-inkline/issues/644)). Typed without
  a space, two or three pieces match different words in the name and up to one
  reading or translation. Each piece needs two letters at the start of a word or
  three inside it, so `;;nounsing` finds an ink translated _Singular Abstract
  Noun Marker_. A number is matched whole, never split between pieces. These
  matches come after the others, which keep their order. Each row shows the
  letters that matched in bold, in its name and in the value it was found by.

### Changed

- The editor's header and size field are tidier
  ([#641](https://github.com/viell-dev/slop-inkline/issues/641)). **Help** and
  the close button are square buttons with only their icons, under every
  **Editor buttons** choice, and **Readings and translations** is the size of
  the other buttons. The brush's **Size** field is two digits wide, with its
  number in the middle. The editor's margin at its right is the same as at its
  other sides, where it was wider by the room kept for a scroll bar. In the
  library, **Filter inks** and the folder menu take a line each at the same
  width at which the cards move **Uses** and **Details** to a row of their own.

- The guide's **What's new** section has one page per public minor version. The
  1.1 pre-releases are covered by 1.2's page, which they led to
  ([#630](https://github.com/viell-dev/slop-inkline/issues/630)).

- The settings are grouped
  ([#588](https://github.com/viell-dev/slop-inkline/issues/588)). **Insert
  trigger** and **Ink folder** come first, then **Ink size** and **Text color**
  under **Appearance**, **Editor buttons**, **Brush size**, and **Shared brush
  size** under **Editor**, and **Grid size** with the guides under **Grid and
  guides**, where **Show in a new editor** is now **Show guides in a new
  editor**. Grid size shows its value in cells, the brush's widths say they are
  in drawing pixels, and Grid size's description is shorter, with a link to the
  guide for how the grid works. Searching the settings for **Symbol size** or
  **Symbol folder** finds them under their new names. Every setting keeps its
  stored value.

- Shift no longer changes what **Move** does
  ([#642](https://github.com/viell-dev/slop-inkline/issues/642)). A drag with
  Shift held goes both ways, as without it, where it used to keep to one
  direction. **Up** and **Down**, and the up and down arrow keys, move the
  drawing by a grid cell's width with **Snap** on and the grid shown, as a drag
  does, and by a pixel otherwise, with Shift or without; before, Shift chose the
  grid cell, whether or not the grid was shown. Shift with the arrow keys still
  moves a picture to trace over by a grid cell while **Move picture** is on.

### Fixed

- A path no longer bends strangely at its corners. Its ink had lumps outside a
  sharp corner and a notch or fillet inside one, as it was saved as one stroke
  turning there. It is now saved as a stroke for each part between two corners,
  which meet round outside the corner and sharp inside it, as the brush would
  leave it. A curve through smooth points is one stroke, as before, and one Undo
  still takes back the whole path. An ink with paths still opens and looks the
  same in earlier versions. A path already saved keeps its bends: draw it again
  to remove them ([#643](https://github.com/viell-dev/slop-inkline/issues/643)).

- A sharp turn between two straight parts that Shift draws in one stroke no
  longer bends the ink, in the same way as a path's corners. Such a stroke is
  now saved as a stroke for each part, meeting where a straight part starts or
  ends, so a corner is round outside and sharp inside. One Undo still takes back
  the whole stroke, **Flat ends** still cuts only its two ends, a turn drawn
  freehand stays as it was drawn, and Erase's strokes that take away exactly
  what the brush passes over are unchanged. An ink with such strokes still opens
  and looks the same in earlier versions. A stroke already saved keeps its
  bends: draw it again to remove them
  ([#647](https://github.com/viell-dev/slop-inkline/issues/647)).

## 1.3.1 - 2026-12-08

This is the second alpha of 1.4.0, the next public release. The drawing editor
has a new tool column, a numbered brush size, and a separate **Snap** switch.
You can draw a missing symbol from the insert trigger and save it as an ink in
your note. Library cards make better use of a narrow sidebar, and **Ink size**
goes up to 400%.

The redesign is still in progress
([#584](https://github.com/viell-dev/slop-inkline/issues/584)). The full editor
in its own tab and the related keyboard shortcuts and ways to open it are still
to come. The interface and its wording can change during the alpha. See [What's
new in 1.4][whats-new-1-4] in the development guide.

Obsidian's community plugins still offer 1.2.0. To try 1.3.1, install
`inkline-1.3.1.zip` from this release's assets, or choose version `1.3.1` in
BRAT. For an existing installation, turn Inkline off before copying the ZIP's
three plugin files, `main.js`, `manifest.json`, and `styles.css`, into its
folder. Keep `data.json` for your settings and turn Inkline back on. BRAT's
**latest** choice moves to 1.3.1 automatically. To go back, use the ZIP for
1.2.0 or choose `1.2.0` explicitly in BRAT. See the
[install guide](https://viell-dev.github.io/slop-inkline/install) for both
methods.

The file format and draft layout are unchanged. Inks saved in 1.3.1 also open in
earlier 1.x releases, and drafts keep the layout used since 0.9.2.

[whats-new-1-4]: https://viell-dev.github.io/slop-inkline/next/whats-new-1.4

### Added

- The user guide has a **What's new** section with highlights and update
  guidance for each release series
  ([#622](https://github.com/viell-dev/slop-inkline/issues/622)).

- The insert trigger's list offers to draw a new ink when no ink has the name
  typed after the trigger
  ([#543](https://github.com/viell-dev/slop-inkline/issues/543)). Its last row,
  such as **Draw moon as a new ink**, opens the editor over the note with the
  name filled in, and the first save puts the ink in place of the trigger and
  the name, or beside them if the note changed meanwhile. Closing the editor
  without saving leaves them as typed. With no ink matching, the row is the
  list's only one, so a list now opens where none did; it is offered only for a
  name without a space or characters a file's name cannot hold.
- **Shared brush size** in the settings, on by default: Draw, Erase, and the
  shapes use one brush size, so a size chosen in one tool is the size in all of
  them ([#605](https://github.com/viell-dev/slop-inkline/issues/605)). Before,
  Draw and the shapes that add ink shared one size, and Erase and the shapes
  that take ink away another. Turned off, each tool keeps a size of its own,
  starting from the shared one, and a shape keeps its one size whether it draws
  or erases; turned back on, every tool takes the size of the tool used last. A
  change applies from the next editor, including the one **Next** opens. The
  sizes last until the editor closes, through **Next**, and inks and drafts do
  not record them. Earlier versions do not have the setting, and drop it when
  they save their settings, so after going back to one and changing a setting
  there, it is on again.
- With **Move** chosen, dragging on the drawing area moves the whole drawing
  with the pointer, both ways, where it used to do nothing
  ([#590](https://github.com/viell-dev/slop-inkline/issues/590)). It moves by
  whole pixels of the drawing, or with **Snap** on by whole grid cells, and with
  Shift held only across or only up and down
  ([#553](https://github.com/viell-dev/slop-inkline/issues/553)). One Undo takes
  back a drag, and Esc before letting go puts the drawing back. While some of
  its ink is in the drawing area, only moving it up or down changes the saved
  ink: a drawing dragged only across saves as it was. The grid's columns go
  across with it.
- The [user guide](https://viell-dev.github.io/slop-inkline/) keeps a version
  for 1.0 as well, under `/1.0/`: the guide to 1.0.2, the last 1.0 release
  ([#621](https://github.com/viell-dev/slop-inkline/issues/621)). The version
  menu leads to it from every version. The pre-releases from 1.1.0 to 1.1.4 have
  no version of their own, as no pre-release has: 1.2's guide describes what
  they led to.

### Changed

- The four brush sizes, S, M, L, and XL, are now a numbered scale of 13 widths
  in the drawing's pixels: 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, and 24,
  a pixel apart from 8 to 16, where a stroke is about as thick as text
  ([#555](https://github.com/viell-dev/slop-inkline/issues/555)). The settings
  row's **Size** field takes a typed width, which goes to the nearest on the
  scale, the larger of two as near, when you press Enter or leave the field;
  text that is not a number, or Esc, puts the width back. The button beside it,
  or the down arrow key in it, opens the list of widths, and the slider steps
  along them. The keys 1 to 4 choose 6, 12, 18, and 24, the widths S, M, L, and
  XL had. The starting width is 11, a little finer than 12, the old M. Inks and
  drafts keep their strokes' widths, and every width is saved as before, so
  older versions open new inks unchanged.
- **Brush size** in the settings is now one of the same widths, stored as
  `brushWidth`, and its default is 11. Updating starts it from the size stored
  before: S, M, L, and XL become 6, 12, 18, and 24. Earlier versions store every
  setting when any one changes, so their M stays 12 whether it was chosen or
  left as the default; settings that were never saved start at 11. The size
  stored before, `brushSize`, stays as it was, so going back to an earlier
  version finds the size chosen there; an earlier version that then saves its
  settings drops the width, and updating again starts from that size once more.
- **Ink size** in the settings now runs from 50% to 400% in steps of 5%, up from
  200%, with the same 100% default and stored setting so existing preferences
  carry over unchanged
  ([#574](https://github.com/viell-dev/slop-inkline/issues/574)). Library cards
  still switch to two columns from 200%. A build older than this reads a stored
  value above 200% as the default 100%, and can overwrite it if it saves
  settings.
- In a narrow sidebar, a library card keeps the name and folder beside the ink's
  button, and puts **Uses** and **Details** side by side in a row of their own
  under both, where the name used to drop under the button
  ([#620](https://github.com/viell-dev/slop-inkline/issues/620)). A card
  switches when its first line would leave the name less than about a dozen
  letters of room, and every card switches together. Only a pane narrower still,
  or a very wide symbol, puts the name under the button.
- Inkline calls a saved item an **ink** and the character it depicts a
  **symbol** ([#587](https://github.com/viell-dev/slop-inkline/issues/587)). In
  the command palette, **Insert symbol** is now **Create and insert ink**,
  **Insert existing symbol** is **Insert existing ink**, **Edit symbol** is
  **Edit ink**, and **Show symbol library** is **Show ink library**. Existing
  hotkeys still work. The sidebar is **Inks**, with **Filter inks**, and the
  settings are **Ink folder**, **Ink size**, and **Text color**. **Make ink**
  still converts a picture's marks into ink in the drawing.
- The editor's controls have a new layout
  ([#552](https://github.com/viell-dev/slop-inkline/issues/552)). The header
  holds the symbol's name, **Readings and translations**, and **Help**. Above
  the drawing area, the general controls hold **Undo**, **Redo**, **Clear**, and
  **Copy from**; **Guides**, **Grid**, **Snap**, **Flat ends**, **Zoom**, and
  **Fit**; and **Save** and **Next** at the end. A tool column beside the
  drawing area holds **Move**, **Draw**, **Erase**, **Ellipse**, **Polygon**,
  **Path**, and **Trace**, one chosen at a time, and the row above the drawing
  area starts with the chosen tool's name and holds its own settings. The status
  line, and a hint while it is empty, are below the drawing area. In a narrow
  editor the rows wrap. The keys are as they were, apart from the changes below:
  - **Pen** and **Eraser** are now the tools **Draw** (P) and **Erase** (E),
    which draw freehand. Ellipse (O), Polygon (Y), and Path (A) are tools of
    their own: pressing a shape's key while it is chosen keeps it chosen, where
    it used to go back to freehand, and Draw or Erase draws freehand again.
  - A shape takes ink away with **Toggle erase** in its row, rather than with
    the eraser chosen beside it, and each shape keeps its own Toggle erase and
    **Toggle fill**, where one fill served all three. Toggle erase has no key
    yet. **Next** takes the tool chosen and each shape's toggles on to the next
    symbol.
  - Choosing Draw or Erase while a polygon or a path is being placed makes it
    ink with the points it has, as choosing another shape did; P and E used to
    change its brush. Toggle erase and a brush size still change it.
  - The brush size field, list, and slider sit in the row for Draw, Erase, and
    the shapes. In Move and Trace, a size key says to choose a tool that draws.
  - **Move**, for the picture, is now **Move picture** (M), in Trace's row with
    **Choose picture…**, **Scale up** (+), **Scale down** (-), **Make ink** (I),
    and **Remove picture**. M and I choose Trace when there is a picture. + and
    − scale the picture whenever Trace is chosen, with Move picture on or off.
    Choosing another tool turns Move picture off, and closes Make ink, making no
    ink. The picture still shows under every tool, and pasting or dropping one
    leaves the tool chosen as it was.
  - **Up** and **Down** are in the new **Move** tool's row; the up and down
    arrow keys still move the drawing whichever tool is chosen.
  - The hint that says to paste, drop, or choose a picture shows only with Trace
    chosen, and Move has a hint of its own.
  - Undo that brings back a polygon or a path that Esc or Clear dropped chooses
    its tool again.
  - Only **Save** is marked as the button to press; **Next** no longer is. The
    tool chosen, and a switch that is on, show a tint of the accent color with
    an outline. **Guides** shows a dotted line, **Grid** a grid of dots, and
    **Toggle fill** a paint bucket.
  - The drawing area is a little narrower, beside the tool column, and the
    controls take less height, so **Zoom** grows larger in a shorter window: in
    a window 976 pixels tall about 1.8 times as large, where it was about 1.7.
  - The editor keeps a place for its scroll bar when it is taller than the
    window allows. In a narrow band of window heights, the scroll bar coming and
    going used to change the drawing area's width over and over, so that the
    drawing did not match it.
- Shift no longer puts points on the grid: the new **Snap** switch (S), beside
  **Grid**, does ([#553](https://github.com/viell-dev/slop-inkline/issues/553)).
  With the grid shown and Snap on, each point you place goes to the nearest dot:
  a stroke's start and end, the end of a straight part that Shift draws, the
  corners of an ellipse's box and of a polygon, and a path's points and handles'
  ends. Snap is off in a new editor, **Next** keeps it, and hiding the grid
  pauses it; with the grid hidden, its button is unavailable and S says why.
  Shift now only keeps what you drag straight or regular, with the grid on or
  off: a straight line with Draw and Erase, a circle with Ellipse, where with
  the grid on it used to snap the box's corners instead, and with Move a drag
  only across or only up and down. With Polygon and Path it does nothing. Shift
  with the arrow keys still moves by a grid cell. **Flat ends** now needs Snap,
  and cuts the ends that Snap put on a row. Letting go of Shift just before the
  mouse button no longer counts as holding it, as where a point goes no longer
  depends on Shift. Saved inks open and look as before.
- **Editor buttons** in the settings now starts at **Icons only**, which leaves
  the most room to draw. Inkline stores every setting whenever one is changed,
  so a vault where any setting was ever changed keeps **Icons and text**, the
  earlier default, until it is chosen again
  ([#552](https://github.com/viell-dev/slop-inkline/issues/552)).

### Fixed

- A long folder's path on a library card was not shortened again as the
  library's pane was resized after its tab moved to another window, so the last
  folder could be cut off, or folders that would fit stayed hidden. It now fits
  in every window the library moves to
  ([#604](https://github.com/viell-dev/slop-inkline/issues/604)).
- Ink shows under the pointer that draws it wherever the editor's layout puts
  the drawing area. When the area's edges fell between the screen's pixels, as
  page zoom, padding from a theme or a CSS snippet, or the editor's width can
  make them, the browser moved and stretched the drawing to fit, and ink could
  show up to about a pixel from the pointer near the area's edges, more at a
  page zoom such as 125% or 150%. The drawing area is now a whole number of the
  screen's pixels across and down, up to one narrower than the room it has.
  Symbols and drafts already saved do not change. A new stroke's points follow
  where its ink shows, so they can be recorded a little differently from before,
  by up to about a pixel and a half at the far side, and a point snapped to the
  grid can then land on the next grid point
  ([#602](https://github.com/viell-dev/slop-inkline/issues/602)).
- An ink clicked in the library while a table cell was being edited could be
  lost: Obsidian passes the change to the cell's own editor a moment later, and
  drops it if another cell opens first, as a click back into the table could do
  on a busy computer. The cell now closes and the ink goes straight into the
  note's text, as the editor's own insertion has done since 1.1.0
  ([#616](https://github.com/viell-dev/slop-inkline/issues/616)).
- The library redrew every card as it finished reading an ink with no readings
  or translations, though nothing on the cards changed, which took away a
  tooltip about to show under a resting pointer. It now redraws only when what a
  card shows changes
  ([#616](https://github.com/viell-dev/slop-inkline/issues/616)).
- When the editor changed size, the drawing area showed blank, without its ink
  or guides, for two frames before it was drawn again, as it was sized again a
  frame later to the size it already had. It is now sized once, and shows blank
  for one frame at most
  ([#618](https://github.com/viell-dev/slop-inkline/issues/618)).
- The library measures cards once the list has a width, so opening the sidebar
  or switching to the library tab no longer flashes the narrow card layout
  ([#631](https://github.com/viell-dev/slop-inkline/issues/631)).

## 1.3.0 - 2026-12-08

This is the first pre-release of the 1.3 line, an alpha of 1.4.0, the next
public release. 1.4.0 redesigns Inkline's interface, and this alpha brings its
first parts: the library shows each symbol as a card, and the lists that insert
a symbol line their rows up on a column for the symbols. Features can still
arrive and change in this line until a goal for 1.4.0 is agreed, and so can
their names: **Details**, which takes the place of the library's **Quick edit**,
is a provisional name.

Most of the redesign is still to come, as
[#584](https://github.com/viell-dev/slop-inkline/issues/584) tracks: among it
the editor's layout and controls
([#552](https://github.com/viell-dev/slop-inkline/issues/552)), an editor that
opens in a tab of its own
([#559](https://github.com/viell-dev/slop-inkline/issues/559)), the commands
([#586](https://github.com/viell-dev/slop-inkline/issues/586)), and the words
Inkline uses for what it stores and draws
([#587](https://github.com/viell-dev/slop-inkline/issues/587)). Until then, the
editor, the commands, and the settings work as they do in 1.2.0.

The guide has a version for each release now. The guide at the site's root goes
on describing 1.2.0, and the
[development version](https://viell-dev.github.io/slop-inkline/next/) describes
what this pre-release is built from, and moves on with later changes.

Obsidian does not offer pre-releases: it goes on offering 1.2.0 from the
community plugins. To try 1.3.0, best in a vault of its own, install
`inkline-1.3.0.zip` from this release's assets by hand, or choose version
`1.3.0` in BRAT, as
[the install guide](https://viell-dev.github.io/slop-inkline/install) says.
Where Inkline is installed already, copy only `main.js`, `manifest.json`, and
`styles.css` into its folder, and keep `data.json`, which holds your settings.
BRAT's **latest** choice moves to 1.3.0 by itself. To go back, install 1.2.0 the
same way.

The file format is unchanged: a symbol saved with 1.3.0 opens in 1.0.0 to 1.2.0,
and drafts keep the layout that every release from 0.9.2 on uses.

### Changed

- The lists that insert a symbol, the insert trigger's and **Inkline: Insert
  existing symbol**'s, the editor's **Copy from**, and **Inkline: Recover
  drafts** show each symbol centred in a column as wide as the widest symbol
  listed, at least as wide as a line is tall, with a faint line before the text,
  so that every row's text starts in the same place. A wide symbol no longer
  shrinks to fit a fixed column. The name, the folder, and the reading or
  translation a row was found by take one line each, cut off with an ellipsis; a
  long folder shortens by dropping the folders between its first and last first,
  as in `Scripts/…/Motion`. A symbol in the vault's top folder, and a draft of
  one, shows _Top folder_
  ([#583](https://github.com/viell-dev/slop-inkline/issues/583)).
- The [user guide](https://viell-dev.github.io/slop-inkline/) has a version for
  each release. The latest public release's stays at its root, the development
  version, which describes what the next release is being built from, is under
  [`/next/`](https://viell-dev.github.io/slop-inkline/next/), and from 1.4.0 on
  each earlier public release's is under its own path, such as `/1.2/`. A menu
  beside the site's title switches between them, and a banner on every version
  but the root's says which it is and links to the root. The guide no longer
  marks what the public release does not have yet **Unreleased**.
- The symbol library shows each symbol as a card
  ([#582](https://github.com/viell-dev/slop-inkline/issues/582)). The symbol is
  as large as in a note's text, at the Symbol size setting, beside its name and,
  under that, its folder, a line each: a long name is cut off at its end, and a
  long folder's path leaves out middle folders before it is cut off. Symbols in
  the vault's top folder say _Top folder_. **Uses** and **Details** stand one
  over the other at the card's end, or from a Symbol size of 200% side by side
  under the folder. Readings, translations, and the notes Uses lists show under
  a line across the card. The filters stay at the top while the cards scroll
  under them. **Quick edit** is now **Details**.

### Fixed

- Text typed straight after saving a new symbol could go to the start of the
  note instead of after the symbol, when Obsidian was busy for a moment as the
  editor closed. The note now gets its cursor back after the symbol at once
  ([#561](https://github.com/viell-dev/slop-inkline/issues/561)).

## 1.2.0 - 2026-12-07

This is the first public release since 1.0.2, and the first of a new minor
version since 1.0.0. It is 1.1.4, the last release candidate, unchanged, and
brings what the pre-releases 1.1.0 to 1.1.4 changed to everyone on the public
releases. The lists below give the main changes, and the sections of 1.1.0 to
1.1.4 give every one.

**To update,** let Obsidian update Inkline under **Settings → Community
plugins**. Or update by hand with `inkline-1.2.0.zip` from this release's
assets, as
[the install guide's Update](https://viell-dev.github.io/slop-inkline/install#update)
says: save any open drawing and turn Inkline off; extract the ZIP outside your
vault, and copy only `main.js`, `manifest.json`, and `styles.css` from its
`inkline/` folder into Inkline's folder in your vault's `.obsidian/plugins/`
directory, keeping `data.json`, which holds your settings; then turn Inkline on
again.

**The file format is unchanged:** symbols saved by 0.9.2 or later open and look
as they did, and a symbol saved with 1.2.0, with paths or without, opens in
1.0.0 to 1.0.2 too. Drafts keep the layout that every release from 0.9.2 on
uses, so a drawing left unsaved in 1.0.2 is offered back after the update.

### Added

- **Path** (A) in the editor places a curve by its points, for curves that are
  hard to draw steadily with a mouse, such as a quarter circle or an S. Click
  for a corner, or press and drag for a smooth point; press Enter to end it,
  drag its points and handles until it looks right, and press Enter again or
  **Finish path** to make it ink. A path is saved as an ordinary stroke
  ([#340](https://github.com/viell-dev/slop-inkline/issues/340),
  [#476](https://github.com/viell-dev/slop-inkline/issues/476)).
- **Inkline: Recover drafts** lists every unsaved drawing kept as a draft, with
  a picture of each, to open again. A draft whose symbol's file is gone or does
  not open, or whose new symbol's note is gone, opens as a new symbol
  ([#298](https://github.com/viell-dev/slop-inkline/issues/298),
  [#390](https://github.com/viell-dev/slop-inkline/issues/390),
  [#473](https://github.com/viell-dev/slop-inkline/issues/473)).
- **Zoom** shows a scroll bar below the drawing area whenever the drawing
  reaches past the view
  ([#477](https://github.com/viell-dev/slop-inkline/issues/477)).

### Changed

- The insert trigger's list, **Inkline: Insert existing symbol**, **Copy from**,
  **Inkline: Recover drafts**, and the library show each symbol as tall as a
  note does, following Obsidian's **Font size** as well as **Symbol size**, in a
  column one and a half times as wide, so that a symbol up to that wide shows at
  its size in notes
  ([#539](https://github.com/viell-dev/slop-inkline/issues/539),
  [#573](https://github.com/viell-dev/slop-inkline/issues/573)).
- Obsidian's image viewer no longer opens on a symbol, so a double-click opens a
  symbol in the editor in Reading view, embedded notes, hover previews, and a
  focused canvas card too
  ([#474](https://github.com/viell-dev/slop-inkline/issues/474)).
- A picture to trace over comes at its own size, one pixel of the drawing to
  each of its pixels, scaled down only to fit the drawing area
  ([#472](https://github.com/viell-dev/slop-inkline/issues/472)).
- A symbol saved without a name passes over a number that a note still links to,
  as one of a deleted symbol
  ([#299](https://github.com/viell-dev/slop-inkline/issues/299)).

### Fixed

- Fixes to saving, drafts, renames, and inserting, among them a first save that
  stopped with "File already exists.", letters typed straight after saving a new
  symbol that came out of order, and a save cut short part-way, as on a full
  disk; and to the editor's **Zoom**, **Fit**, **Clear**, **Make ink**,
  **Move**, and polygons, and to the guide. The sections of 1.1.0 to 1.1.4 list
  each.

## 1.1.4 - 2026-12-07

This is the fifth pre-release of the 1.1 line, and the first release candidate
of 1.2.0, the next public release: the build intended to become 1.2.0. It
answers the owner's look at 1.1.3
([#571](https://github.com/viell-dev/slop-inkline/issues/571)): every list of
symbols now shows a symbol at the size it has in notes, following **Font size**
and **Symbol size**, rather than in a 48-pixel square. The owner is asked to
look at that in
[the test request](https://github.com/viell-dev/slop-inkline/issues/576), which
1.2.0 waits for.

Obsidian does not offer pre-releases: it goes on offering 1.0.2 from the
community plugins. To try 1.1.4, install `inkline-1.1.4.zip` from this release's
assets by hand, or choose version `1.1.4` in BRAT, as
[the install guide](https://viell-dev.github.io/slop-inkline/install) says.
Where Inkline is installed already, copy only `main.js`, `manifest.json`, and
`styles.css` into its folder, and keep `data.json`, which holds your settings.
BRAT's **latest** choice moves to 1.1.4 by itself. To go back, install 1.1.3 or
1.0.2 the same way.

The file format is unchanged: a symbol saved with 1.1.4 opens in 1.0.0 to 1.1.3,
and drafts keep the layout that every release from 0.9.2 on uses.

### Changed

- The insert trigger's list, **Inkline: Insert existing symbol**, **Copy from**,
  **Inkline: Recover drafts**, and the library show each symbol as tall as a
  note does, following Obsidian's **Font size** and **Symbol size**: 24 pixels
  at the defaults and 48 at Symbol size 200%, where 1.1.3 showed it in a square
  48 pixels on a side whatever the settings. Its column is one and a half times
  as wide as it is tall, so a symbol up to that wide shows at its size in notes,
  and a wider one smaller. A small mark that tells two symbols apart shows in a
  list as it does in a note, and a larger Symbol size shows it in both. At the
  defaults, the insert trigger's list shows more rows at a time again, and in
  the library a name has more room beside its picture
  ([#573](https://github.com/viell-dev/slop-inkline/issues/573)).

## 1.1.3 - 2026-12-06

This is the fourth pre-release of the 1.1 line, and the first beta of 1.2.0, the
next public release: the owner agreed the goal for 1.2.0 in
[#453](https://github.com/viell-dev/slop-inkline/issues/453), and this build
completes its features, so only fixes and polish follow. It shows each symbol
larger in every list of them, so that look-alike symbols can be told apart; the
owner is asked to look at that in
[the test request](https://github.com/viell-dev/slop-inkline/issues/571), which
the release candidate waits for. It also shows the symbol at **Symbol size** in
the editor's line of text, brings a small drawing into view when **Zoom** turns
on, puts the focus back on the drawing after **Keep drawing**, starts **Make
ink** the right way round for a symbol cropped close, and no longer deletes a
file another program put at a new symbol's path when a save is cut short. The
guide says more about drawing symbols that read well at text size.

Obsidian does not offer pre-releases: it goes on offering 1.0.2 from the
community plugins. To try 1.1.3, install `inkline-1.1.3.zip` from this release's
assets by hand, or choose version `1.1.3` in BRAT, as
[the install guide](https://viell-dev.github.io/slop-inkline/install) says.
Where Inkline is installed already, copy only `main.js`, `manifest.json`, and
`styles.css` into its folder, and keep `data.json`, which holds your settings.
BRAT's **latest** choice moves to 1.1.3 by itself. To go back, install 1.1.2 or
1.0.2 the same way.

The file format is unchanged: a symbol saved with 1.1.3 opens in 1.0.0 to 1.1.2,
and drafts keep the layout that every release from 0.9.2 on uses.

### Changed

- The insert trigger's list, **Inkline: Insert existing symbol**, **Copy from**,
  **Inkline: Recover drafts**, and the library show each symbol larger, in a
  square 48 pixels on a side, so that a small mark that tells two symbols apart
  shows there. The lists showed a symbol 22.5 pixels tall at the default
  **Symbol size**, and the library 26. The square follows Obsidian's zoom, and
  no longer **Symbol size**, which now sizes symbols in notes only. A symbol
  wider than it is tall shows a little smaller, and the insert trigger's list
  shows four rows at a time without scrolling, where it showed seven. In the
  library, a name has a little less room, so a shorter one wraps onto its second
  line, beside the picture
  ([#539](https://github.com/viell-dev/slop-inkline/issues/539)).

### Fixed

- **Clear** with a polygon or a path still being placed, or a path waiting for
  **Finish path**, dropped the shape with the rest of the drawing, and Undo
  brought back only the rest, which on a drawing with nothing else was nothing.
  Now one Undo brings back both, the shape as it was, with its own steps to
  undo, as after Esc. A shape that Esc dropped also stays for Undo through a
  Clear that has nothing to take away
  ([#501](https://github.com/viell-dev/slop-inkline/issues/501)).
- On Windows and macOS, **Reload** took nothing in after **The symbol changed on
  disk** asked about a file of a deleted symbol's name in its folder there again
  in another letter case, as `signs/gate.ink.png` for `Signs/gate.ink.png`, and
  said "The file was deleted; saving makes it again". Now it takes that file in,
  as it does any change on disk: the editor finds the file there whenever it
  looks, as its save does
  ([#486](https://github.com/viell-dev/slop-inkline/issues/486)).
- A draft opened as a new symbol, from **Inkline: Recover drafts** or a symbol
  whose file does not open, whose save writes over a file that an earlier save
  of the same drawing made, as a new symbol's first save that could not insert
  its embed, is now kept for that file before the save writes it. The draft
  still named what the file held before, so that if Obsidian stopped during the
  write, the file held the drawing, the draft no longer matched it, and opening
  the draft as a new symbol again made the symbol a second time. Now it is that
  file's own draft, which opening the file offers, as **Inkline: Recover
  drafts** does, and restoring it there makes no second symbol. A write that
  stopped part-way, leaving a file that does not open, still leaves the draft to
  open as a new symbol beside it
  ([#502](https://github.com/viell-dev/slop-inkline/issues/502)).
- Quick edit's readings and translations fields now fit their text in a window
  that the library's tab is moved to, as by dragging it into a popout window. On
  an older Obsidian installer, such as 1.5.8, whose browser cannot fit a field
  to its text, Inkline fits the fields itself, and there a field made narrower
  in that window could stay too short for its text until the window the tab came
  from drew again, or for good once that window had closed
  ([#503](https://github.com/viell-dev/slop-inkline/issues/503)).
- A symbol's draft whose drawing its file holds moved sideways is now dropped as
  the symbol opens, and left out of **Inkline: Recover drafts**, as one that
  brings back nothing. A save moves the drawing so that the file starts at the
  ink's left edge, as after drawing left of the ink or erasing its leftmost
  stroke, and the draft kept as the save began had the strokes where they were,
  so that if Obsidian stopped once the save had written the file, opening the
  symbol asked to restore that draft and said its strokes might not line up,
  though restoring it brought back the same drawing
  ([#508](https://github.com/viell-dev/slop-inkline/issues/508)).
- **Restore the unsaved drawing?** said that a draft's strokes might not line up
  whenever the symbol was saved again after the draft was kept, though only a
  draft that takes its picture to draw over from the file can come back out of
  line, as the save may have moved that picture. A draft that keeps its own
  picture, or has none, comes back whole, as every draft kept while a save
  writes does. For such a draft the question now says that restoring puts its
  drawing in place of the saved one
  ([#520](https://github.com/viell-dev/slop-inkline/issues/520)).
- **Keep drawing**, in the question that closing with unsaved changes asks, left
  the focus where it had been before the question. After Esc in the name field,
  or in the readings or translations, the next keys meant for the tools, such as
  E for the eraser, were typed into that field. After the close button or a
  click outside the editor, the focus was on nothing, and Enter did not end a
  polygon or a path being placed, though the status line said it would. Keep
  drawing, by its button or Esc, now puts the focus on the drawing area, as
  closing Help does
  ([#528](https://github.com/viell-dev/slop-inkline/issues/528)).
- The line of text under the editor's drawing area now shows the symbol at the
  **Symbol size** setting, as notes do. It showed it at 100% whatever the
  setting was, so that at 200% the symbol there was half as tall as in a note.
  It stands on the line's baseline as in a note, and at 200% makes the line two
  lines tall, for which the drawing area makes room while zoomed. A symbol wider
  than the line shrinks evenly to fit it, as in a note
  ([#534](https://github.com/viell-dev/slop-inkline/issues/534)).
- **Zoom** magnified about the middle of the view, so a small symbol drawn at
  the left of the drawing area, where a new drawing starts, was out of sight in
  the zoomed view, or showed as a sliver at its edge. Now, when the zoomed view
  would show none of the drawing, or cut off part of a drawing it has room for,
  Zoom puts the drawing in its middle, as **Fit** does, counting a polygon or a
  path still being placed. An empty drawing, and one wider than the zoomed view
  with part of it in view, are magnified about the middle as before
  ([#541](https://github.com/viell-dev/slop-inkline/issues/541)).
- A save that makes a symbol's file, the first of a new symbol or one that makes
  a deleted symbol again, could delete a file that another program, such as a
  sync tool, put at the symbol's path. When the copy that puts the file in place
  stopped part-way, as on a full disk, and left the start of the symbol there,
  Inkline read that part and then removed the file at the path, which by then
  could be the other program's. Now the part stays: the editor says that the
  file holds what was written before it stopped, and saving again writes the
  whole symbol over it while the file still holds only that part. If another
  file has taken its place, the editor asks about it, as about any change, and a
  new symbol is saved under the next number, or its name is refused as taken
  ([#560](https://github.com/viell-dev/slop-inkline/issues/560)).
- **Make ink** started with **Light ink** on for a dark symbol that covered more
  than half of what the drawing area showed of an opaque picture, as a sign
  cropped close from a screenshot or a solid block scaled up to fill the line,
  so that its preview was a hollow frame: the white ground as ink and the symbol
  as a hole. A light symbol on a dark ground started the other way round. Now
  Make ink takes the edges of what the drawing area shows as the ground, and the
  ink as the other side of the threshold, however much of the picture the symbol
  covers. Where the edges are mixed, as where the drawing area cuts through a
  symbol, it takes the smaller part as the ink, as before. Pictures with
  transparency start as before
  ([#535](https://github.com/viell-dev/slop-inkline/issues/535)).
- [Drawing](https://viell-dev.github.io/slop-inkline/drawing#straight-lines-and-the-grid)
  and [Settings](https://viell-dev.github.io/slop-inkline/settings) now say how
  to get a grid whose rows are as far apart as its columns, for a script built
  on an even lattice: turn off the ascender, cap height, and descender under
  **Guides**. With every line on, the rows are spaced to meet each line, so a
  diagonal drawn dot by dot bends where it crosses one
  ([#531](https://github.com/viell-dev/slop-inkline/issues/531)).
- [Drawing](https://viell-dev.github.io/slop-inkline/drawing#polygons) said that
  two open polygons meeting at a corner make a sharp one. They do only at a
  right angle: at any other, their square ends stick out past the corner or stop
  short of its point. It now says to draw such a corner as one polygon through
  it ([#530](https://github.com/viell-dev/slop-inkline/issues/530)).
- The **Zoom** button's tooltip, the guide, and its table of keys said that Zoom
  shows the drawing twice as large. It shows it up to twice as large, as
  **Help** says: the drawing area grows no taller than a little over half the
  window, so with the editor at its full width the drawing is twice as large
  only in a window about 1,130 pixels tall or taller.
  [Drawing](https://viell-dev.github.io/slop-inkline/drawing#guides-view-and-width)
  now says so ([#529](https://github.com/viell-dev/slop-inkline/issues/529)).
- [Drawing](https://viell-dev.github.io/slop-inkline/drawing) and
  [Known limits](https://viell-dev.github.io/slop-inkline/limits#shapes) now say
  what to do about three things the brush does to shapes: a filled shape reaches
  half the brush's width past its corners, so choose S to fill on the grid, and
  place an eraser shape's corners that much inside the hole; an unfilled ellipse
  no more than one and a half times the brush's width across has no hole, so
  draw small rings with a thinner brush; and a polygon's side cannot be as short
  as half the brush's width, so choose a thinner brush, or place both its
  corners on the grid with Shift
  ([#551](https://github.com/viell-dev/slop-inkline/issues/551)).
- [Drawing](https://viell-dev.github.io/slop-inkline/drawing#draw-and-erase) and
  [Settings](https://viell-dev.github.io/slop-inkline/settings) now say what
  detail a symbol keeps in a note: at Symbol size 100% in 16-pixel text, brush S
  shows as a grey line, and strokes run together under about 8 of the drawing's
  pixels apart, where at 200% S shows mostly as dark as the text and strokes 4
  apart stay apart. Drawing also says how heavy each brush is against a symbol's
  height, to draw fine lines large and broad parts as filled shapes
  ([#536](https://github.com/viell-dev/slop-inkline/issues/536)).
- [Drawing](https://viell-dev.github.io/slop-inkline/drawing#guides-view-and-width)
  and
  [Known limits](https://viell-dev.github.io/slop-inkline/limits#symbols-in-a-line-of-text)
  now say how far apart symbols stand: 16 of the drawing's pixels with nothing
  typed between them, 2 pixels of the screen in 16-pixel text at Symbol size
  100%, so that the parts of one symbol must stand closer, about 8 apart or
  less, to read as one. They also say to type a space where the script has one,
  which adds about 4 pixels and does not grow with Symbol size, and that no
  setting changes the space beside a symbol
  ([#537](https://github.com/viell-dev/slop-inkline/issues/537)).
- [Symbols in notes](https://viell-dev.github.io/slop-inkline/notes#how-symbols-show)
  and
  [Known limits](https://viell-dev.github.io/slop-inkline/limits#symbols-in-a-line-of-text)
  now say that a line can break before or after any symbol, between two symbols
  or a symbol and a letter, even with a word joiner, a no-break space, or a
  narrow no-break space between them, so that a word written as several symbols
  can start on one line and end on the next. In Reading view, an HTML span with
  `white-space:nowrap` keeps symbols together, but Live Preview then shows the
  embeds as their text
  ([#538](https://github.com/viell-dev/slop-inkline/issues/538)).

## 1.1.2 - 2026-11-28

This is the third pre-release of the 1.1 line, an alpha of 1.2.0, the next
public release. Features can still arrive and change in this line until a goal
for 1.2.0 is agreed. It fixes what a review of 1.1.1 found after it was
published: a path still being placed or waiting for **Finish path** is now kept
in the draft, and the close button or a click outside the editor no longer drops
it; a drawing recovered as a new symbol can no longer be left on another symbol
by a crash during its first save; and **Zoom**'s scroll bar keeps its thumb
under the pointer and has a name for screen readers. The owner's
[test request](https://github.com/viell-dev/slop-inkline/issues/483), which
1.2.0 waits for, now covers 1.1.2.

Obsidian does not offer pre-releases: it goes on offering 1.0.2 from the
community plugins. To try 1.1.2, install `inkline-1.1.2.zip` from this release's
assets by hand, or choose version `1.1.2` in BRAT, as
[the install guide](https://viell-dev.github.io/slop-inkline/install) says.
Where Inkline is installed already, copy only `main.js`, `manifest.json`, and
`styles.css` into its folder, and keep `data.json`, which holds your settings.
BRAT's **latest** choice moves to 1.1.2 by itself. To go back, install 1.1.1 or
1.0.2 the same way.

The file format is unchanged: a symbol saved with 1.1.2 opens in 1.0.0 to 1.1.1,
and drafts keep the layout that every release from 0.9.2 on uses.

### Fixed

- A draft opened as a new symbol, from **Inkline: Recover drafts** or a symbol
  whose file does not open, now stays the old symbol's until its first save has
  made the new file, and that file's from then on. Its first save named the file
  it was about to make before anything was there, so that if Obsidian stopped,
  or Inkline was turned off, before that save was refused, as for a name typed
  that another symbol came to as it was saved, the draft stayed kept for that
  other symbol, which then offered it as its own when it opened. While such a
  save waits for Obsidian, the editor now says to get the drawing back with
  **Inkline: Recover drafts** after a restart
  ([#487](https://github.com/viell-dev/slop-inkline/issues/487)).
- **Zoom**'s scroll bar keeps its thumb under the pointer for the whole of a
  drag. In a drag begun with the view moved off the drawing, by the wheel or the
  arrow keys, the thumb stayed at the end of its track while the pointer went
  on, or the bar went before the drag ended, though the view moved as it should.
  Screen readers also name the bar now, for the drawing area, where they read
  only that it was a scroll bar
  ([#490](https://github.com/viell-dev/slop-inkline/issues/490)).
- A path waiting for **Finish path**, or still being placed, and a polygon still
  being placed, were in no draft, so closing Obsidian or a crash lost them with
  every adjustment, and the close button or a click outside the editor dropped
  them for good. Now the draft keeps such a shape as the ink it would become,
  kept again as each point or corner is placed, each drag is let go, and each
  Undo, and restoring the draft brings it back as ink. The close button and a
  click outside leave it as it is and ask whether to save, as for any unsaved
  change: **Save** makes it ink, and **Keep drawing** goes back to it, with the
  status line saying how to finish or drop it. Esc still drops it, and Undo now
  brings it back, until anything else is drawn or changed. A cancelled press,
  which a mouse does not normally send, takes back only what that press did
  ([#489](https://github.com/viell-dev/slop-inkline/issues/489)).

## 1.1.1 - 2026-11-28

This is the second pre-release of the 1.1 line, an alpha of 1.2.0, the next
public release. Features can still arrive and change in this line until a goal
for 1.2.0 is agreed. It answers the owner's report on 1.1.0 in
[#446](https://github.com/viell-dev/slop-inkline/issues/446): a path waits to be
adjusted until **Finish path** makes it ink, **Inkline: Recover drafts** lists
every unsaved drawing, Obsidian's image viewer stays shut for symbols so that a
double-click opens the editor, a picture to trace comes at its own size and
scales about its middle in small steps, and **Zoom** has a scroll bar. The owner
is asked to try these in
[the test request](https://github.com/viell-dev/slop-inkline/issues/483), which
1.2.0 waits for.

Obsidian does not offer pre-releases: it goes on offering 1.0.2 from the
community plugins. To try 1.1.1, install `inkline-1.1.1.zip` from this release's
assets by hand, or choose version `1.1.1` in BRAT, as
[the install guide](https://viell-dev.github.io/slop-inkline/install) says.
Where Inkline is installed already, copy only `main.js`, `manifest.json`, and
`styles.css` into its folder, and keep `data.json`, which holds your settings.
BRAT's **latest** choice moves to 1.1.1 by itself. To go back, install 1.0.2 the
same way.

The file format is unchanged: a symbol saved with 1.1.1 opens in 1.0.0 to 1.0.2,
and drafts keep the layout that every release from 0.9.2 on uses.

### Added

- **Zoom** shows a scroll bar below the drawing area whenever the drawing
  reaches past the view, so that you can see where the view is in a wide symbol
  and that there is more of it to either side. Drag its thumb to move along the
  drawing, or press its track to bring the thumb there. Its row stays for as
  long as Zoom is on, so that the bar coming or going never moves the drawing
  under the pointer
  ([#477](https://github.com/viell-dev/slop-inkline/issues/477)).

### Changed

- **Inkline: Recover drafts** now lists every unsaved drawing kept as a draft,
  other than one an open editor has, where it listed only those whose symbol's
  file was gone or did not open, or whose new symbol's note was gone. Each row
  says what choosing it does. Choosing a symbol whose file opens opens it, which
  asks to restore that draft, even when the symbol has another. A new symbol's
  draft whose note is still there opens as a new symbol inserted in no note, as
  the draft does not record where in the note it was to go, and the question
  says to insert it with **Inkline: Insert existing symbol** once it is saved.
  With nothing to list, the list says so and stays open, in place of a long
  notice that went before it could be read. Drafts are kept as before
  ([#473](https://github.com/viell-dev/slop-inkline/issues/473)).
- Obsidian's image viewer, which shows a picture at its full size, no longer
  opens on a symbol, which is made to be read at the size of the text around it:
  not on a click in Reading view, embedded notes, hover previews, and a focused
  canvas card, nor in Live Preview on a click on a symbol already selected, or
  on Space. So a double-click now opens a symbol in the editor in all those
  places, where the viewer took its second click, and a selected symbol in Live
  Preview no longer opens and closes the viewer instead. A callout in Live
  Preview still shows its text on a click, so right-click a symbol there for
  **Edit symbol**. Every other picture keeps the viewer, and so do symbols once
  Inkline is off. The viewer opened on another picture still goes through the
  note's symbols with the arrow keys, as Inkline cannot leave them out of its
  list ([#474](https://github.com/viell-dev/slop-inkline/issues/474)).
- A path no longer becomes ink as soon as it ends. Ending it, with Enter or a
  click on its last point, or closing it on its first point, leaves it waiting,
  open or closed, with no curve following the pointer, for its points and
  handles to be dragged until it looks right; a click then places nothing, and
  nothing else is drawn meanwhile. Enter again, or the new **Finish path**
  button, makes it ink; the button also does while the path is still being
  placed. Undo takes back each adjustment, then the ending itself, back to
  placing the path. Choosing another shape, saving, and **Next** make a waiting
  path ink as they do one being placed, and Esc drops it. Paths are still saved
  as ordinary strokes
  ([#476](https://github.com/viell-dev/slop-inkline/issues/476)).
- A picture to trace over now comes at its own size, one pixel of the drawing to
  each of its pixels, rather than as tall as a capital letter, and is scaled
  down only when it is wider or taller than the drawing area shows, to fit there
  whole. A symbol's own image, chosen as the picture, lies where its strokes
  are, one line tall from the top of the drawing area to its bottom, rather than
  shrunk to between the cap height and the baseline. With **Move** on, the wheel
  scales the picture about its middle, wherever the pointer is, and by about a
  twentieth a notch rather than a fifth; + and − take the same smaller steps
  ([#472](https://github.com/viell-dev/slop-inkline/issues/472)).

### Fixed

- A draft opened as a new symbol, from **Inkline: Recover drafts** or a symbol
  whose file does not open, whose first save was refused, as for a name typed
  that another symbol came to as it was saved, stayed kept for that other
  symbol, which then offered it as its own when it opened. Now the draft stays
  the old symbol's, as before the save, for the next save to make the file
  ([#437](https://github.com/viell-dev/slop-inkline/issues/437)).
- On Windows and macOS, a deleted symbol whose folder was there again in another
  letter case, as `signs` for `Signs`, stopped every save that made it again
  with Obsidian's "Folder already exists." Now it is saved in that folder, which
  those systems read as the same one. A file of its name already there, as after
  the folder's letter case was changed outside Obsidian, is the file at its
  path: written over if it holds what the editor last saved, and asked about
  otherwise, as any change is
  ([#436](https://github.com/viell-dev/slop-inkline/issues/436)).
- **Make ink**, **Zoom**, and **Fit** pressed while **Move** drags the picture
  now wait until you let go, as they do while you draw. They acted at once: Make
  ink's row, opening above the drawing area, or a zoom, changing its height,
  moved the drawing under the pointer, and the picture ended that far from where
  you put it. Make ink's row also stays until you let go, during a drag or a
  stroke, when Make ink closes for another reason, as when a picture pasted then
  replaces the one it was open for
  ([#444](https://github.com/viell-dev/slop-inkline/issues/444)).
- A picture dragged with **Move** now comes back under the pointer as you go on
  or let go when the drawing moves under the pointer during the drag, as when
  Obsidian's page zoom or the window's size changes. It used to move with the
  drawing and stay that far from the pointer, and a page zoom could also make it
  jump. **Readings and translations** opened or closed while you draw a stroke
  now ends the stroke where it showed, as a change to the window's size does,
  rather than moving the drawing under the rest of it
  ([#445](https://github.com/viell-dev/slop-inkline/issues/445)).

## 1.1.0 - 2026-11-22

This is the first pre-release since 1.0.0, an alpha of 1.2.0, the next public
release. Features can still arrive and change in this line until a goal for
1.2.0 is agreed. Its main new feature is **Path**, for curves placed by their
points; the owner is asked to try it, with two smaller changes, in
[the test request](https://github.com/viell-dev/slop-inkline/issues/446), which
1.2.0 waits for.

Obsidian does not offer pre-releases: it goes on offering 1.0.2 from the
community plugins. To try 1.1.0, best in a vault of its own, install
`inkline-1.1.0.zip` from this release's assets by hand, or choose version
`1.1.0` in BRAT, as
[the install guide](https://viell-dev.github.io/slop-inkline/install) says.
BRAT's **latest** choice moves to it by itself. To go back, install 1.0.2 the
same way.

The file format is unchanged: a symbol saved with 1.1.0, with paths or without,
opens in 1.0.0 to 1.0.2, and drafts keep the layout that every release from
0.9.2 on uses.

### Added

- A draft kept for a symbol whose file is gone or does not open, as one cut
  short by a crash while it was saved, or deleted or moved while Inkline was
  off, can be opened as a new symbol, which used to take a long way round
  through the guide. Opening such a symbol asks **Open the unsaved drawing as a
  new symbol?**, and **Inkline: Recover drafts** lists such drafts, other than
  one that a symbol's editor has open, with a picture of each, where it was kept
  for, and when. The new symbol starts with the draft's strokes, name, readings
  and translations, and any picture to draw over that the draft kept itself; its
  first save makes a new file in the old one's folder, inserted into no note,
  and leaves a file that does not open as it is. Drafts that a newer version of
  Inkline kept are left as they are
  ([#298](https://github.com/viell-dev/slop-inkline/issues/298)).
- **Inkline: Recover drafts** also lists a new symbol's draft whose note is
  gone, which only a new symbol started in that note offered. It opens as a new
  symbol, inserted into no note, where new symbols go; if its first save had
  made a file, saving writes over that file while it holds what that save wrote,
  and otherwise leaves it as it is and makes another
  ([#390](https://github.com/viell-dev/slop-inkline/issues/390)).
- **Path** (A) in the editor places a curve by its points, for curves that are
  hard to draw steadily with a mouse, such as a quarter circle or an S
  ([#340](https://github.com/viell-dev/slop-inkline/issues/340)). Click for a
  corner, or press and drag for a smooth point, whose handle sets the curve's
  direction there. While the path is placed, a point or a handle's end can be
  dragged to move it, and Undo takes back the last point or drag. A click on the
  first point closes the path, a click on the last or Enter ends it, and Esc
  drops it. Shift puts points and handles' ends on the grid, **Toggle fill**
  fills a closed path, and **Flat ends** cuts its ends on the grid as it cuts a
  freehand stroke's. Once it ends, a path is ordinary ink: it is saved as a
  stroke along the curve of a kind the file format already has, so a symbol with
  paths opens and looks the same in earlier versions of Inkline.

### Changed

- A symbol saved without a name passes over a number that a note still links to,
  so a note that embeds a deleted symbol no longer shows the next new symbol in
  its folder in its place. A link counts as Obsidian would resolve it, once
  Obsidian has read the note's links after opening the vault
  ([#299](https://github.com/viell-dev/slop-inkline/issues/299)).

### Fixed

- Typing the insert trigger no longer opens the list where Reading view shows
  code, or nothing, in four kinds of note
  ([#271](https://github.com/viell-dev/slop-inkline/issues/271)). In a list
  item, a line indented less than the item's text, before or after the place,
  makes Reading view take fewer columns from all of the item's lines, which can
  make code of lines that looked like text, or end a fence or a heading
  elsewhere; the list now follows it in every item that holds the place, where
  it followed only a later line in the innermost one. A footnote's text is read
  as Reading view shows it at the note's end, as a note of its own, so a fence
  in it makes code, as does indenting its first line by eight columns after the
  label, and a `<code>` that the rest of the note or another footnote leaves
  open makes all of it code; it ends where Reading view ends it, at a definition
  only where one reads in full, and before a line over an underline. A `$$` math
  block lists nothing, where an embed shows nothing, and where math has an error
  that shows its text. And a line of seven spaces under `1. a` and a blank line,
  which Reading view shows as text, lists again: an item numbered 0 to 9 with a
  `.` whose text starts an odd number of columns in loses a column more from its
  later lines. A callout's title after a task's box, as in
  `- [ ] > [!note] title`, is read as the title, where the box was taken for its
  start. The few notes still read otherwise, such as link reference definitions
  over more lines, are in
  [#435](https://github.com/viell-dev/slop-inkline/issues/435). Rare, unusual
  layouts may still open the list where Reading view shows code, in far fewer
  notes than before.
- A polygon drawn with a large brush showed a faint, lighter line inside its ink
  at a corner, where the parts the line is drawn in meet, and a filled polygon
  showed it outside the fill. It no longer does. The shape is the same, and so
  is the file format: a symbol saved before keeps the line in its image until it
  is saved again ([#368](https://github.com/viell-dev/slop-inkline/issues/368)).
- Typing straight after saving a new symbol keeps its letters in order. As the
  editor closes, Inkline puts the cursor back after the symbol, in case the note
  changed while you drew, and gives the note the focus if nothing has it, as
  when a change on disk took a table cell's editor away. It did both a moment
  later, and on a busy computer that moment could come after your first key: the
  second key then went in front of the first, so `xy` became `yx`, and a click,
  a shortcut, or a paste had its cursor moved after it. In a table cell whose
  editor a change on disk took away, the first key went nowhere. Now both happen
  as the editor closes, before any key
  ([#387](https://github.com/viell-dev/slop-inkline/issues/387),
  [#429](https://github.com/viell-dev/slop-inkline/issues/429)).
- A symbol's file replaced while the editor saved it, deleted and another put at
  its path through Obsidian, as by another plugin or a sync tool working through
  it, could have the save find no file, go to make it again, and stop with
  Obsidian's "File already exists." Now the save looks at the new file, says
  "Not saved: the file changed on disk", and asks about it, as it does when it
  finds the new file first. Nothing was written over the new file unasked,
  either way. A save that makes a deleted symbol's folder again no longer stops
  with "Folder already exists." when the folder comes back meanwhile: it saves
  into it ([#379](https://github.com/viell-dev/slop-inkline/issues/379)).
- A save that made a symbol's file, the first save of a new symbol, or of a
  draft opened as one, or a save that made a deleted symbol again, could write
  over a file that another plugin or a sync tool asked Obsidian for in the
  moment after Obsidian's check of the path and before its write, without a
  question. Now the save writes the symbol first to a file of Inkline's own,
  which the vault does not list, and has Obsidian copy it into place, which
  makes the file only where nothing is and checks that as it makes it. A file
  that comes meanwhile, through Obsidian or from a program outside it, is left
  as it is: for a deleted symbol, the editor asks about it, as about any change
  ([#413](https://github.com/viell-dev/slop-inkline/issues/413)).
- A new symbol's first save stopped with Obsidian's "File already exists." when
  a file came to its path as it was made. Now a numbered symbol takes the next
  free number, and a name typed for it is refused as one already taken
  ([#388](https://github.com/viell-dev/slop-inkline/issues/388)).
- On Windows and macOS, a file whose name differs from a deleted symbol's only
  in letter case stopped every save that made the symbol again with Obsidian's
  "File already exists." Now the editor names that file, and says to rename or
  move it. After a save that could not make a deleted symbol again, the status
  line keeps saying why, where it went back to "The file was deleted; saving
  makes it again"
  ([#414](https://github.com/viell-dev/slop-inkline/issues/414)).
- When a save's own write stopped part-way, as on a full disk, the part left
  could not be read, and the editor then refused every save until the file was
  deleted by hand, with nothing saying that it was what was left of its own
  save. Now a save that makes a symbol's file leaves nothing at its path when
  its write stops, and a save of a symbol whose file is there says what the part
  left is, and the next save writes the whole symbol over it, however many times
  in a row a write stops: that part holds only the start of what the save writes
  ([#425](https://github.com/viell-dev/slop-inkline/issues/425)).
- Ink shows under the pointer that draws it when a theme or a CSS snippet gives
  the drawing area padding, which Inkline's own styles do not. The ink landed
  away from the pointer by the padding, and the brush's circle was the wrong
  size and showed over the padding too. Now the drawing fills the area inside
  the padding, the pointer is mapped from there, and the brush's circle shows
  only there, at the size the brush draws
  ([#378](https://github.com/viell-dev/slop-inkline/issues/378)).
- The brush's circle stays on the pointer when a theme or a CSS snippet gives
  the drawing area a margin, which Inkline's own styles do not. It showed away
  from the pointer by the margin, though the ink went where the pointer was
  ([#394](https://github.com/viell-dev/slop-inkline/issues/394)).
- **Zoom** pressed while you draw a stroke or a shape, with the pen or the
  eraser, or while you press a polygon's corner or a path's point or handle, now
  waits until you let go, by its key and by its button. It used to zoom at once,
  which moved where the pointer fell in the drawing, so letting go without
  moving ended the stroke somewhere other than it showed
  ([#382](https://github.com/viell-dev/slop-inkline/issues/382)).
- **Inkline: Insert existing symbol** in a table cell in Live Preview keeps the
  symbol when you type straight after choosing it. On a busy computer, a key
  that came before the cell had taken the symbol made it leave the symbol out,
  keeping only the letter
  ([#415](https://github.com/viell-dev/slop-inkline/issues/415)).
- **Fit** pressed while you draw now waits until you let go, as **Zoom** does.
  Moving along a zoomed drawing with the wheel or the left and right arrow keys
  while you draw now takes what you draw with it, on to where the pointer is in
  the drawing, and shows it there at once, so a long stroke can go past the edge
  of the view; it used to stay where it was until you moved or let go, and
  letting go then drew a part that never showed. A change to the window's or the
  editor's size, or to Obsidian's page zoom (Ctrl+= and Ctrl+−), while you draw
  now ends the stroke where it showed, if it moves the drawing under the
  pointer, as the pointer may have moved with the window
  ([#393](https://github.com/viell-dev/slop-inkline/issues/393),
  [#418](https://github.com/viell-dev/slop-inkline/issues/418)).
- A stroke started while the editor's status line showed a message of two lines,
  as **Zoom**'s does in a narrow window, now starts where you pressed. The press
  empties the message, which made the editor shorter, and Obsidian, which keeps
  the editor in the middle of the window, moved the drawing under the pointer,
  so the stroke's first point was a few pixels off from the rest. A message of
  two lines said while you drew, such as **Flat ends**' reason for doing
  nothing, moved it in the same way. While you hold the pointer down on the
  drawing area, the lines below it and the picture's row above it now keep their
  height; a message that needs more room shows whole once you let go. **Make
  ink** pressed while you draw now opens or closes its row once you let go, as
  **Zoom** does: opened at once, the row moved the drawing by its height under
  the pointer in the middle of the stroke. Meanwhile, its button shows what it
  will be, a save makes ink only if it stays open, and it does not open behind a
  question that comes before you let go
  ([#427](https://github.com/viell-dev/slop-inkline/issues/427)).
- A rename of a symbol that was renamed elsewhere, deleted and replaced, or
  whose new name another symbol took, while Quick edit wrote its readings and
  translations or the editor its drawing, is refused at once. It used to read,
  and save, every open note first, and so waited on a slow disk for a refusal
  that was coming anyway
  ([#279](https://github.com/viell-dev/slop-inkline/issues/279)).
- Quick edit says why the readings and translations cannot be typed in, as for a
  file that is not a whole PNG, together with a refused name's reason. One used
  to hide the other: the fields closed with no reason given, or the file's
  reason went for good
  ([#279](https://github.com/viell-dev/slop-inkline/issues/279)).
- Quick edit no longer goes back to what the file said earlier after a save that
  found the file changed, when a read of the file from before the save came back
  late. The fields said that saving would replace the earlier text, and the next
  **Save** was refused again
  ([#279](https://github.com/viell-dev/slop-inkline/issues/279)).
- When a Quick edit save leaves the row open, as one refused because the file
  changed does, the row takes in a change that reached the file while the save
  ran. Such a change was left until the file changed again or **Save** was
  pressed again: other text showed what the file had said a moment earlier, and
  a file cut short or deleted in that moment left the fields open with no reason
  given. When the change closes the fields, the focus goes to the name, which
  can still change, rather than staying in a field that cannot be typed in
  ([#423](https://github.com/viell-dev/slop-inkline/issues/423)).
- In a PDF exported with Obsidian's **Export to PDF**, symbols in text colour no
  longer show a faint one-pixel line along an edge of their box in some PDF
  viewers, Obsidian's own PDF view among them, at some zoom levels. Each prints
  from a copy of its own pixels in the colour its text prints in, the way a
  symbol in stored colour prints, rather than through a mask, which the browser
  Obsidian is built on writes into a PDF in a way those viewers draw with the
  line. Symbols keep their size, baseline, and colour. Exporting waits for the
  copies while they are being made; a symbol whose copy has got no further for
  ten seconds, or cannot be made, prints as before
  ([#255](https://github.com/viell-dev/slop-inkline/issues/255)).

## 1.0.2 - 2026-11-19

A fix release for 1.0.1. The file format is unchanged: symbols open and look as
they did, and a symbol saved with 1.0.2 opens in 1.0.0 and 1.0.1 too.

**To update,** let Obsidian update Inkline under **Settings → Community
plugins**, or install `inkline-1.0.2.zip` from this release's assets: extract it
into your vault's `.obsidian/plugins/` directory, replacing the three files of
the version before, as
[the install guide](https://viell-dev.github.io/slop-inkline/install#update)
says.

### Fixed

- The eraser takes away exactly what its circle passes over, and what it has
  taken stays taken as you go on, but for a straight part that Shift draws,
  which follows the pointer until you let go of Shift, as with the pen. Behind a
  large brush moving along a curve, the edge it left in the ink used to shift
  while erasing, and a little ink came back beside its way, some of it for good.
  An eraser stroke drawn freehand is now saved as the area its brush swept, as a
  filled shape the file format already has, so symbols stay in the same format
  and open in earlier versions of Inkline as before, and what the editor shows
  while you erase is what it saves, unless **Zoom** is pressed during the
  stroke, which can move where any stroke ends
  ([#382](https://github.com/viell-dev/slop-inkline/issues/382)). In the strokes
  measured, such a stroke held about three times the points of a pen stroke as
  long, and up to nearly seven times for a slow curve with the largest brush. A
  tap with that brush holds a few dozen points, where the pen's holds one. A
  reopened symbol places its grid by where such a stroke ends, and no longer by
  where it starts. A tap with the eraser is the brush's circle saved the same
  way. An eraser stroke that starts with Flat ends and the grid both on is drawn
  as before, so that its ends can stop flush with a row, and its edge can still
  shift along a curve, as
  [Known limits](https://viell-dev.github.io/slop-inkline/limits#in-general)
  says; turn Flat ends off to erase along a curve. Pen strokes, the eraser's
  shapes, and eraser strokes saved before are as they were, and so is the grid
  that a symbol saved before places when it opens again
  ([#341](https://github.com/viell-dev/slop-inkline/issues/341)).
- Inkline follows a canvas card's own editor from the moment it appears, rather
  than once it takes the focus, tens of milliseconds later. A symbol that
  changed in between kept its old picture there, and an editor that never took
  the focus would never have been followed, its symbols keeping their old
  pictures without Inkline's menu or double-click
  ([#336](https://github.com/viell-dev/slop-inkline/issues/336)).
- A symbol that changes, as through sync, while some of its images are out of
  the page now shows its new picture in them when Obsidian puts the same images
  back with the addresses they had, as it does with parts of Reading view as it
  lays a note out again, and with a canvas card's own editor, which it moves
  into a frame of its own as it opens. Those images kept the old picture until
  the note or the editor was shown again. An image that Obsidian makes anew,
  rather than puts back, is not covered: one made with an address from before
  the change can still show the old picture until the note is shown again
  ([#281](https://github.com/viell-dev/slop-inkline/issues/281)).

## 1.0.1 - 2026-11-18

A fix release for 1.0.0. The file format is unchanged: symbols open and look as
they did, and a symbol saved with 1.0.1 opens in 1.0.0 too.

**To update,** let Obsidian update Inkline under **Settings → Community
plugins**, or install `inkline-1.0.1.zip` from this release's assets: extract it
into your vault's `.obsidian/plugins/` directory, replacing the three files of
the version before, as
[the install guide](https://viell-dev.github.io/slop-inkline/install#update)
says.

### Fixed

- A filled polygon or ellipse keeps the brush's width around it. Closing a
  filled polygon left only the area through its corners, half the brush's width
  smaller on every side than its sides had shown while it was placed, and a
  filled ellipse came out as much smaller than the same ellipse unfilled. Each
  now leaves the same shape as with **Toggle fill** off, with its inside filled
  too, so a filled and an unfilled shape drawn across the same corners have the
  same outer edge, with the pen or the eraser. One Undo takes back the whole
  shape. Files stay as they were: a filled shape is saved as two kinds of stroke
  the format already has, so a symbol drawn with this release opens in 1.0.0,
  and symbols already saved look as before
  ([#342](https://github.com/viell-dev/slop-inkline/issues/342)).
- Ink shows under the pointer that draws it at the bottom of the drawing area
  too, where it showed up to 2 CSS pixels above it, in the usual view and in
  **Zoom** alike, as the area's border took its height from the drawing
  ([#359](https://github.com/viell-dev/slop-inkline/issues/359)). Strokes were
  always saved where the pointer was, and the grid, the guides, and the ink
  lined up with one another; the drawing area is now 2 pixels taller.
- The editor's status line no longer keeps a message that has stopped applying,
  such as "Zoomed out" after **Fit**, or "Polygon dropped" once the threshold
  moves in **Make ink**
  ([#302](https://github.com/viell-dev/slop-inkline/issues/302)). Whatever you
  do replaces it, with what that did, or with nothing when there is nothing to
  say, which a screen reader does not announce. Through actions with nothing of
  their own to say, "Saving…" and "Draft not kept" stay until the save ends or a
  draft is kept again.
- Going back from a later version of Inkline, as by choosing an earlier version
  in BRAT or installing an older ZIP, keeps the unsaved drawings that the later
  version kept as drafts, if it keeps them in a way this version cannot read.
  Inkline used to drop such drafts, with their pictures, as soon as an editor
  opened or a file was renamed. This version cannot restore them, and the later
  version offers them again once you update. Opening their symbol says so, when
  this version can tell which symbol they are for, and it drops those it can
  tell the age of 30 days after they were kept, as it does its own. Every
  release from 0.9.2 on keeps drafts the same way, so none has lost one like
  this yet ([#300](https://github.com/viell-dev/slop-inkline/issues/300)).
- In a right-to-left interface, as Obsidian's in Hebrew, Inkline's notices keep
  the full stop at the end of their English, where they used to put it at the
  start, as in ".There are no symbols to insert yet". Other plugins' notices,
  and Obsidian's, are laid out as before. Tooltips needed no change: measured on
  the screen, Inkline's keep their closing brackets in place, as in "Pen (P)",
  and the guide's known limits no longer say otherwise
  ([#267](https://github.com/viell-dev/slop-inkline/issues/267)).
- The **Fit** button's tooltip, and the table of keys in the guide, said that
  Fit shows all of a drawing wider than the view. That is so out of **Zoom**; in
  Zoom, Fit centres the drawing and stays zoomed, as the guide and **Help** say
  ([#363](https://github.com/viell-dev/slop-inkline/issues/363)).
- [Known limits](https://viell-dev.github.io/slop-inkline/limits#in-general) now
  says that the edge the eraser leaves can shift behind a large brush moving
  along a curve, and that a little ink can come back beside the way it went,
  with what to do instead
  ([#341](https://github.com/viell-dev/slop-inkline/issues/341)).

## 1.0.0 - 2026-11-16

This is Inkline's first stable release. It is 0.9.5, the last release candidate,
with the changes below.

**The file format is frozen from this release.** Symbols saved by 0.9.2 or later
open as they are, strokes included, as the format has not changed since then,
and every symbol saved from now on keeps opening and looking the same in later
versions. A symbol saved by a version before 0.9.2 still looks as it did, and
opens as a picture to draw over, as it has since 0.9.2.

**To install it,** use Obsidian's community plugins, under **Settings →
Community plugins → Browse**, once Inkline appears there; Obsidian then offers
its updates. Or install it now with `inkline-1.0.0.zip` from this release's
assets: extract it into your vault's `.obsidian/plugins/` directory, replacing
an earlier version's three files, as
[the install guide](https://viell-dev.github.io/slop-inkline/install) says.
Obsidian's community plugins offer public releases only, those with an even
minor version. Later pre-releases, such as 1.1.0, are on GitHub only, to install
by their ZIP or with BRAT.

### Changed

- While a row of the library is in Quick edit, its own buttons stay at its top:
  the symbol, which still inserts it, **Uses**, which waits as the other rows'
  do, and **Quick edit**, shown pressed, which closes the row as **Cancel**
  does. The fields take the place of the readings, translations, and notes under
  them, rather than of the whole row, and no longer repeat the symbol's picture
  beside its name
  ([#294](https://github.com/viell-dev/slop-inkline/issues/294)).
- When a symbol does not open, because its file is not a valid PNG or its
  strokes cannot be read, and Inkline keeps a draft of it, as after a crash cut
  short a save, the notice says that the draft is kept. The editor offers a
  draft only for a symbol that opens at the draft's path, so such a draft used
  to wait unseen until it expired.
  [Saving and recovery](https://viell-dev.github.io/slop-inkline/recovery#drafts-whose-symbol-is-gone-or-does-not-open)
  now says how to get it back, and how to get back a draft whose symbol was
  renamed or deleted while Inkline was off.

### Fixed

- A new symbol whose note was deleted while it was drawn, as by sync or on
  another device, is saved, and a notice says that it was not inserted, as its
  note was deleted. The editor then closes as after any save. Its file used to
  be written, while the editor said "Not saved" with a path on the disk, and
  every save after failed the same way, so that only **Discard** closed it. If
  the note is deleted after the symbol went in, later saves and renames of the
  symbol work, where a rename used to say "Not saved" too, and **Next** says
  that it started no other symbol, where it used to open one for the deleted
  note. A note put at the deleted one's path is never given the embed.
- A new symbol with nothing drawn, no stroke of the pen and no picture as its
  base layer, is not saved: Save, Mod+S, and **Next** leave the editor open, and
  its status line says "Not saved: nothing drawn yet". An untouched new editor
  used to save an empty symbol and insert it, and a second click on **Next**,
  landing on the next editor, did the same. A symbol that has a file still saves
  when erased to nothing.
- The editor's **Help**, the **Zoom** button's tooltip, and the line Zoom shows
  as it turns on said that the arrow keys move along a zoomed drawing. Only the
  left and right arrow keys do; the up and down arrow keys move the drawing.
- The guide said that a symbol saved by a newer version of Inkline does not
  open. It is a symbol saved in a newer version of the file format that does
  not: one that a later Inkline saved in a format this one reads opens as usual.
- [Known limits](https://viell-dev.github.io/slop-inkline/limits#files-and-sizes)
  now says that symbols saved without a name take the lowest free number on
  every device, so that two devices can give two symbols the same name before
  they sync, and a sync tool keep only one of them, and that a new symbol can
  take the number of a deleted one that a note still embeds
  ([#299](https://github.com/viell-dev/slop-inkline/issues/299)).
- [Known limits](https://viell-dev.github.io/slop-inkline/limits#in-general) now
  says that a line whose first letter is in a symbol's name, as
  `8 ![[مرحبا.ink.png]]`, runs in that name's direction in Live Preview, and not
  in Reading view, and how to give the line its own
  ([#301](https://github.com/viell-dev/slop-inkline/issues/301)).

## 0.9.5 - 2026-11-15

This is the fourth release candidate of 1.0.0: a build meant to become 1.0.0
with only its version number and documents changed. The owner is asked to look
at it in
[their test request](https://github.com/viell-dev/slop-inkline/issues/294).

0.9.4 did not become 1.0.0: the owner's pass on it
([#289](https://github.com/viell-dev/slop-inkline/issues/289)) asked for four
changes to the library, which are all here: more space around a symbol's
readings and translations, with their labels in bold, Quick edit's fields that
fit what they hold, the other rows' buttons disabled while a row is in Quick
edit, and a labelled, bulleted list of the notes that use a symbol. Nothing else
changes, and the file format is as it was, so symbols and drafts from 0.9.2 on
open as they did.

### Changed

- In the library, a symbol's readings and translations start at the row's edge,
  at the size of Quick edit's labels, with **Readings:** and **Translations:**
  in bold, and with 4 px more space above and below them, so that a row that has
  them is 12 px from the next. The notes that **Uses** lists follow them as part
  of the same list, under a bold **Uses:**, each with a bullet, at the same size
  ([#289](https://github.com/viell-dev/slop-inkline/issues/289)).
- Quick edit's readings and translations fields grow and shrink with what they
  hold, from two lines to eight, and scroll past that. A field dragged to a
  height of its own keeps it
  ([#289](https://github.com/viell-dev/slop-inkline/issues/289)).

### Fixed

- While a row is in Quick edit, the other rows' **Uses** and **Quick edit**
  buttons, and **Show more**, are disabled until it closes. A click on **Uses**
  used to open or close its list only once the form closed, and one on another
  **Quick edit** only put the focus back in the open form, which looked like
  nothing. A symbol's button still inserts it meanwhile, and the notes listed
  still open ([#289](https://github.com/viell-dev/slop-inkline/issues/289)).

## 0.9.4 - 2026-11-15

This is the third release candidate of 1.0.0: a build meant to become 1.0.0 with
only its version number and documents changed, for its last checks. The owner is
asked to try it in
[their test request](https://github.com/viell-dev/slop-inkline/issues/289).

0.9.3 did not become 1.0.0: the owner's pass on it
([#212](https://github.com/viell-dev/slop-inkline/issues/212)) asked for symbols
to stand on the text's baseline, space between the library's rows, one Quick
edit for a symbol's name, readings, and translations, and a double-click that
opens a symbol in the editor. They are all here, with the fixes found since. The
file format is unchanged, so symbols and drafts from 0.9.2 and 0.9.3 open as
they did.

### Added

- Double-clicking a symbol opens it in the editor, as **Edit symbol** does, in
  Live Preview, a table in Live Preview, a canvas card or note that is not
  focused, and a canvas text card's own editor
  ([#264](https://github.com/viell-dev/slop-inkline/issues/264)). Obsidian's
  image viewer no longer opens on the second click there, nor does the canvas
  card open its text, and the first click does what it did before. In Reading
  view, embedded notes, hover previews, and a focused canvas card, a click opens
  the image viewer as before, so right-click a symbol there for **Edit symbol**.
- Each release now carries a copy of the
  [file format](https://viell-dev.github.io/slop-inkline/file-format)'s
  specification as of that release, named by the format's version and the
  document's revision: `inkline-file-format-version-1-revision-1.md`. It is
  listed in `SHA256SUMS` and attested like the other files, so that what symbol
  files hold stays described wherever a release is kept. Installing does not
  need it: the install ZIP and the three plugin files are as before.

### Changed

- In the library, **Quick edit** takes the place of **Rename** and the button
  with the translation icon. It opens a symbol's name, readings, and
  translations together in its row, and one **Save** writes the readings and
  translations and then renames the symbol, with links following as before. A
  name that would be refused is refused before anything is written. If one part
  fails, the row says which, keeps everything you typed, and **Save** tries
  again what is left. The count of notes that use a symbol is now the **Uses
  (2)** button, which lists them as before
  ([#263](https://github.com/viell-dev/slop-inkline/issues/263)).
- Inkline's description in Obsidian's list of plugins now says what it is for:
  "Draw symbols that no font has, then write with them inline in your notes like
  characters. Each one is saved as a plain PNG image." The README, the guide's
  home page, and the directory listing say the same in more words: Inkline is
  for writing notes in a script that no font has, whether you are working it out
  from a game or making it up for a language of your own, by writing a symbol
  down easily and using it again easily.
- The README and the guide describe a symbol's readings and translations as the
  place for how it is read and what it means, which can be edited without
  changing a note, and say that the list of symbols finds one by them as well as
  by its name.
- The README and the guide call the characters that open the list of symbols the
  insert trigger, as its setting does, and give `;;` as its default, since the
  setting can change it.
- The README, the guide, and the directory listing say that a symbol takes the
  size and colour of the text around it by default, since the settings can
  change both. The guide's home page and the listing no longer list what Inkline
  is not, and Known limits no longer says what Inkline "does not do yet", or
  heads its general limits "Not there yet". These four changes, from Inkline's
  description to this one, change only text, not how Inkline works.

### Fixed

- The `;;` list follows Reading view in more places when it tells code from
  text, so that it neither opens in code nor stays closed in text there:
  - Inline code starts and ends where Reading view finds it. A backtick inside a
    wiki link, a link's address, a `%%` comment, math, a web address, or an HTML
    tag starts none, and inline code inside emphasis, strikethrough, a
    highlight, a link's text, or square brackets ends where they do: in
    `` **`a** b` `` nothing is code, while ``**`code`**`` is code
    ([#243](https://github.com/viell-dev/slop-inkline/issues/243)).
  - A tab after a quote's `>`, or after a list item's marker and a space, makes
    the line indented code, unless it goes on in a paragraph; spaces before a
    tab do not ([#249](https://github.com/viell-dev/slop-inkline/issues/249)).
  - A line without `>` stays in its quote after a heading, a code block, a
    table, or a `>` alone, as it does after a paragraph, unless it starts a
    block that ends the quote
    ([#250](https://github.com/viell-dev/slop-inkline/issues/250)).
  - `%%` comment and `$$` math blocks, link reference definitions, task boxes,
    headings underlined with `===`, the line after an empty list item, and the
    end of a table are read as Reading view reads them.
  - The list lists nothing in a block of HTML, where an embed shows as text and
    code, as in `<pre><code>`, cannot be told from text, nor in a paragraph too
    long to read in time, such as one of a thousand brackets that nothing
    closes. After a `<code>` or `<pre>` tag, in any form, `<code/>` included, it
    lists nothing until the note closes it with `</code>` or `</pre>`, over
    blank lines and other blocks too. A closing tag counts only where the
    browser reads it as one: not inside an HTML comment, a quoted attribute, a
    `<textarea>` or `<style>`, a table's cell, or a footnote, and not past eight
    or more nested blocks. It lists nothing inside an HTML tag or comment, a
    `%%` comment, or inline math, where an embed shows nothing, nor in a
    `<textarea>`'s text, and nothing in the rest of a note after a comment, tag,
    or quote that a block of HTML leaves open, or after a `<script>`, an
    `<svg>`, or a `<math>`.

  A few rare notes are still read otherwise
  ([#271](https://github.com/viell-dev/slop-inkline/issues/271)).

- A symbol stands on the baseline of the text beside it wherever it falls in the
  line, and the symbols of a line line up with each other
  ([#261](https://github.com/viell-dev/slop-inkline/issues/261)). Before, by
  where it fell, a symbol's ink could sit three quarters of a pixel higher than
  the letters beside it in Obsidian's default 16-pixel text, so that two copies
  of one symbol in a line could differ; now it stands exactly on their baseline
  there. At some other text sizes, Symbol sizes, and zoom levels it can still
  stand off the letters, as the text and the symbols are each drawn on whole
  pixels of the screen: up to about a pixel at 100% zoom, and at other zoom
  levels up to 1.75 pixels in Obsidian 1.13.4 and 1.00 in 1.15.1. The symbols of
  a line stand within half a pixel of each other at 100% zoom, and within a
  pixel at other zoom levels. Symbols shown in their stored colour were not
  affected.
- A symbol with a size written into its embed, such as `![[wide.ink.png|1000]]`,
  that is wider than the space it is shown in stays on the baseline when
  Obsidian shrinks it to fit, in notes, tables, hover previews and exported PDFs
  ([#245](https://github.com/viell-dev/slop-inkline/issues/245)). Before, it sat
  a few pixels below it: 7.5 pixels in a hover preview.
- Turning Inkline off while Obsidian is still renaming a symbol you have just
  saved, as while it asks whether to update links, no longer leaves a draft that
  the editor offers back though the file holds the drawing. A stroke drawn after
  that save is offered back under the symbol's new name, with the picture it was
  drawn over, where it used to stay in a draft that nothing offered
  ([#247](https://github.com/viell-dev/slop-inkline/issues/247)). Opening a
  symbol now drops, without asking, a draft that would bring back nothing its
  file lacks.
- The library's rows have space between them, so that the line of readings and
  translations under a row no longer reads as part of the row below it
  ([#262](https://github.com/viell-dev/slop-inkline/issues/262)).
- Resting the pointer over empty space in the library's list, or over a row's
  readings and translations, no longer shows a "Symbols" tooltip at the bottom
  of the list. Screen readers still hear the list's name
  ([#262](https://github.com/viell-dev/slop-inkline/issues/262)).
- A save no longer writes over a file that another plugin or a sync tool,
  working through Obsidian, put at a symbol's path in its place while the save
  looked at the symbol for the last time. Obsidian reads and writes the vault's
  files one after another, so what was asked of it during that look came before
  the save's write. A save now waits for it and looks again: the library refuses
  a symbol that has gone, and the editor asks about a file that changed. On a
  disk still busy after three such looks, or in a version of Obsidian that keeps
  its line where Inkline cannot see it, a save writes as before, as
  [Known limits](https://viell-dev.github.io/slop-inkline/limits#a-file-written-at-the-moment-inkline-saves)
  says. A save that finds its file gone once it has written says so, and keeps
  what was drawn or typed
  ([#280](https://github.com/viell-dev/slop-inkline/issues/280)).

- In a right-to-left interface, as Obsidian's in Hebrew, a symbol's picture in
  the insert trigger's list, Insert existing symbol, Copy from, and the library
  starts at the right of its column, as the mirrored row has it, rather than at
  the left. Inkline's English in the editor and its Help and in the library
  keeps its full stops and ellipses where English puts them: "Choose picture…"
  no longer shows as "…Choose picture"
  ([#256](https://github.com/viell-dev/slop-inkline/issues/256)). Notices and
  tooltips still move them, as Known limits says.

## 0.9.3 - 2026-11-12

This is the second release candidate of 1.0.0: a build meant to become 1.0.0
unchanged, for its last checks. The owner is asked to try it in
[their test request](https://github.com/viell-dev/slop-inkline/issues/212).

0.9.2 did not become 1.0.0: a review of the whole code after it was published
([#217](https://github.com/viell-dev/slop-inkline/issues/217)) found that a
rename could move another file than the one you chose
([#218](https://github.com/viell-dev/slop-inkline/issues/218)). That is fixed
here, with the review's other findings. The file format is unchanged, so symbols
and drafts from 0.9.2 open as they did.

### Fixed

- The `;;` list no longer opens in inline code that started on an earlier line
  of its paragraph, where Enter put an embed into the code
  ([#219](https://github.com/viell-dev/slop-inkline/issues/219)). A callout's
  title line is read on its own, as Reading view shows it: inline code in it
  ends with the line, and a table can start on the line under it
  ([#248](https://github.com/viell-dev/slop-inkline/issues/248)).
- The `;;` list opens again in the text after a quote or a list item holding a
  fenced code block that was never closed: the block ends with the quote or the
  item, as Reading view shows it. **Inkline: Edit symbol** works on an embed
  there too ([#220](https://github.com/viell-dev/slop-inkline/issues/220)).
- The list follows Reading view in a few more places where it differed: it lists
  nothing in a code block made by indenting lines, which it now tells from a
  list item's indented text, nor in a fenced code block opened on a list item's
  own line, nor after a run of backticks that only a shorter run closes, and it
  reads each of a table's cells on its own. **Inkline: Edit symbol** is not
  offered on an embed in an indented code block, which shows it as text.
- Turning Inkline off closes **Inkline: Insert existing symbol**, which stayed
  open and could still insert a symbol into the note
  ([#221](https://github.com/viell-dev/slop-inkline/issues/221)). Nothing else
  Inkline started acts once it is off either: **Edit symbol** in a symbol's menu
  left open does nothing, and a rename or a change of readings and translations
  that the library was still saving stops and says so, as the editor's saves
  already did, unless it had reached Obsidian. A rename that Obsidian has not
  begun, from the library or the editor, saves no open note after that, and one
  waiting for Obsidian to index the vault or finish another rename stops at
  once. One that Obsidian has begun finishes, as before, and the embed of a new
  symbol renamed as it was saved now follows it to the new name, where it kept
  the old one, which no longer named a file. Turned off just as it starts,
  before Obsidian's window is ready or while it reads its settings, Inkline no
  longer goes on showing symbols as characters, or leaves its commands behind
  ([#222](https://github.com/viell-dev/slop-inkline/issues/222)).
- A symbol wider than the space it is in, as a very wide one can be in a hover
  preview, a table cell, a narrow pane, or a PDF page, or at a larger Symbol
  size, is no longer squeezed sideways. It shrinks evenly to fit, whole and in
  the proportions it was drawn in, and stays on the baseline. Before, only its
  width gave way, so a symbol near the widest a file can be showed about a
  quarter too narrow at the default size in a hover preview
  ([#241](https://github.com/viell-dev/slop-inkline/issues/241)).
- A rename, from the library or the editor, no longer renames another file when
  the symbol is deleted and a file is put at its path while the rename saves the
  open notes or the drawing, or while Obsidian finishes indexing the vault or
  another rename before it moves the file. The symbol is checked again once
  nothing is left to wait for, and Obsidian begins to move it in that same step.
  A symbol deleted, replaced, or renamed elsewhere meanwhile, or whose new name
  another symbol has taken, is not renamed: the name you typed stays to try
  again. A change that still reaches the file before Obsidian moves it, such as
  one made outside Obsidian at that moment, is reported with where the symbol is
  now, rather than taken for a rename that went well
  ([#218](https://github.com/viell-dev/slop-inkline/issues/218)).
- Text typed in a note while a rename saves the other open notes is saved too
  before the rename, so that Obsidian's update of the links can't write over it
  ([#218](https://github.com/viell-dev/slop-inkline/issues/218)).
- `COM¹`, `COM²`, `COM³`, `LPT¹`, `LPT²`, and `LPT³`, which Windows keeps for
  its ports as it keeps `COM1`, are refused as a symbol's or a folder's name,
  with an extension too. A symbol that already has such a name keeps it when
  saved ([#225](https://github.com/viell-dev/slop-inkline/issues/225)).
- A draft is no longer refused for room that pictures no draft needs take up.
  Each **Copy from**, **Make ink**, or reload that gave the drawing a new base
  layer kept the old one's picture in the vault's local storage too, until
  Inkline next looked for drafts to offer, so a few of them in one editor could
  fill it. The old picture now goes as soon as the draft that replaces it is
  kept, and never before
  ([#223](https://github.com/viell-dev/slop-inkline/issues/223)).
- The editor no longer keeps every base layer it has shown in memory until it
  closes. One that Undo and Redo can no longer reach, after a new change past an
  Undo or once it is further back than Undo goes, is let go
  ([#224](https://github.com/viell-dev/slop-inkline/issues/224)).
- The guide said that symbols keep showing in other Markdown apps and on GitHub,
  but those show Obsidian's own embed, such as `![[tower.ink.png]]`, as text.
  [Without Inkline](https://viell-dev.github.io/slop-inkline/without-inkline#in-other-apps)
  now says what another app needs, with the Obsidian settings that write such
  links and an example from a note in a folder
  ([#231](https://github.com/viell-dev/slop-inkline/issues/231)).
- The description prepared for Obsidian's community directory said that Inkline
  reads nothing outside your vault. It now says that it keeps drafts in
  Obsidian's storage on your computer, and reads nothing else unless you choose,
  drop, or paste a picture to trace over, which can come from anywhere. The
  security policy says the same
  ([#233](https://github.com/viell-dev/slop-inkline/issues/233)).
- The README starts with installing Inkline and drawing a first symbol
  ([#232](https://github.com/viell-dev/slop-inkline/issues/232)).

## 0.9.2 - 2026-11-07

This is the first release candidate of 1.0.0: a build meant to become 1.0.0
unchanged, for its last checks. The owner is asked to try it in
[their test request](https://github.com/viell-dev/slop-inkline/issues/212).

**Symbols saved by any earlier version open as pictures to draw over, without
their strokes.** The file format is now final, by the owner's decision in
[#144](https://github.com/viell-dev/slop-inkline/issues/144), after a
[review of every rule in it](https://github.com/viell-dev/slop-inkline/issues/172),
and Inkline no longer reads what earlier versions stored. Your symbols and the
notes that use them don't change, and they look as they did. In the editor, such
a symbol says why it has no strokes, and saving it stores strokes from then on.
Unsaved drafts from earlier versions are dropped, so finish what you are drawing
before you update.

What else is new since 0.9.1:

- **Readings and translations.** A symbol can record how it is read and what it
  means, apart from its name, and the lists find it by either.
- **The grid is a guide.** Nothing snaps to it unless Shift is held, and **Flat
  ends** only ever cuts along a row.
- **Typing goes on after a symbol,** as after a typed character, and names line
  up in the lists.
- **Large symbols no longer freeze Obsidian** while they open or save.
- **A save or a rename that stalls says so,** with how to get your work back.

### Added

- A symbol can record readings and translations, apart from its file's name, one
  to a line, so that correcting a guess changes no note and needs no rename.
  Fill them in beside the name in the editor, or in the library, beside
  **Rename**, where saving changes the file's text and nothing else, in a file
  the editor won't open too. A row shows what a symbol holds
  ([#187](https://github.com/viell-dev/slop-inkline/issues/187)).
- The `;;` list, **Inkline: Insert existing symbol**, **Copy from**, and the
  library's filter find a symbol by a reading or translation as well as by name,
  and a row found that way shows why. Accents need no typing, but a mark that
  makes another sound counts: `sa` finds `šá`, and `は` does not find `ば`. They
  read the vault's symbols in the background, without slowing typing, what just
  changed first, and say so while they may be missing some
  ([#189](https://github.com/viell-dev/slop-inkline/issues/189)).
- A save that Obsidian does not finish, as on a drive that stops answering, says
  so after a few seconds, in the editor and the library, with how to get your
  work back. Saving goes on by itself if Obsidian finishes, and the library's
  fields can be closed meanwhile
  ([#198](https://github.com/viell-dev/slop-inkline/pull/198)).
- The editor's status line says why a file with no strokes opened as a picture
  to draw over, as every symbol saved by an earlier version now does.

### Changed

- The grid is now a guide, and snaps only while Shift is held, for the pen, the
  eraser, Ellipse, and Polygon. A click between its dots stays where you
  clicked, and a stroke's ends stay where you pressed and let go, so that you
  can keep the grid on just to judge distances. Each thing you place goes by
  Shift at that moment: a stroke's start at the press, its end at the release,
  an ellipse's corners likewise, and each polygon corner at its click. With the
  grid on, Shift on Ellipse snaps instead of making a circle; with the grid off,
  it still makes one
  ([#169](https://github.com/viell-dev/slop-inkline/issues/169)).
- **Flat ends** applies to ends that Shift put on the grid. A freehand end is
  not on a grid line, and stays round. The button is available as before
  ([#169](https://github.com/viell-dev/slop-inkline/issues/169)).
- On a symbol you open again, the grid lines up with the ends you put on it with
  Shift, as freehand ends no longer lie on it
  ([#169](https://github.com/viell-dev/slop-inkline/issues/169)).
- Names now line up across rows in the `;;` list, **Inkline: Insert existing
  symbol**, **Copy from**, and the symbol library, as each picture has a column
  of its own. A symbol wider than the column shows whole, at a smaller size
  ([#171](https://github.com/viell-dev/slop-inkline/issues/171)).
- The cursor now lands just after a symbol that **Save** or **Next** inserts, as
  after a typed character, so that typing goes on after it, in a table cell in
  Live Preview too. **Next** still puts a run of symbols in the order they were
  drawn, and the cursor ends after the last, also when the last drawing is
  discarded after the note changed on disk. Selected text stays as it was
  ([#170](https://github.com/viell-dev/slop-inkline/issues/170)).
- **Inkline: Insert existing symbol** places a symbol as the other routes do:
  just after a link or embed the cursor is inside, rather than splitting it, and
  beside selected text, rather than replacing it
  ([#173](https://github.com/viell-dev/slop-inkline/issues/173)).
- A row of the symbol library keeps its picture, name, and buttons on one line
  in the default sidebar, however long the name is. The name has the room the
  row's narrower buttons leave, and they line up across rows. In a sidebar
  narrower than about 285 pixels, they drop below the name together.
- An editor open on a symbol tells a change to its readings or translations from
  a change to its drawing. A change to the text alone, from the library or by
  sync, asks nothing and takes the text in, with unsaved strokes and Undo left
  alone, and a draft no longer warns that its strokes may not line up. Text you
  typed in a field the file changed too stays, with a note of what saving
  replaces, as in the library
  ([#195](https://github.com/viell-dev/slop-inkline/issues/195)).
- The file format is rewritten for the first public release, after a review of
  every rule in it, and
  [its specification](https://viell-dev.github.io/slop-inkline/file-format) now
  stands alone. It also defines where a symbol's readings and translations go:
  PNG text chunks, which a program that changes the file must keep.
- The record moves to a chunk of its own, `inKL`, marked as depending on the
  image, so that a program that changes the image drops it and leaves a picture,
  rather than leave strokes behind that bring the old image back. The format
  version comes first in it, outside the compression, so that any later version
  is recognised whatever else it holds.
- A symbol whose strokes cannot be read is no longer opened as a picture, which
  replaced them on saving: it does not open, a notice says why, and **Copy
  from** starts a new symbol from what it shows.
- A symbol's image is 192 pixels high and at most 4096 wide, down from 8192, and
  a record holds no other geometry. Strokes record no pressure. A fill has no
  brush size, and only a smooth stroke's ends can be cut, `"up"` or `"down"`. A
  symbol holds at most 250,000 points, down from 1,000,000, which keeps the
  memory a small crafted file can ask for lower. It does not bound how long such
  a file can keep the editor busy, as
  [Known limits](https://viell-dev.github.io/slop-inkline/limits#files-and-sizes)
  says.
- A single click draws a round dot exactly as wide as the brush, centred on the
  click, rather than a short stroke a little wider, running down and right.
- Every pixel of a symbol's image holds the same grey, however transparent, so
  that a viewer that scales the image shows no dark fringe.
- How a stroke's outline is drawn is now specified in full and kept in Inkline's
  own source, so that it no longer depends on the perfect-freehand package.
- Every limit of the file format is now tested at the limit and just past it,
  with its number written out, and a recorded list of hashes holds the pinned
  test files, so that neither can change by mistake once the format is permanent
  ([#197](https://github.com/viell-dev/slop-inkline/issues/197)).

### Fixed

- A click on a button in the symbol library no longer does nothing when the list
  redraws between the press and the release, as it could just after a symbol was
  made, or while the vault's symbols were being read. The list now waits for the
  release, so one click is enough
  ([#204](https://github.com/viell-dev/slop-inkline/issues/204)). Space does the
  same, which a button acts on when the key comes up
  ([#209](https://github.com/viell-dev/slop-inkline/issues/209)).
- A rename that Obsidian does not finish, as on a drive that stops answering, no
  longer leaves the library's row stuck, or the editor at "Saving…", with
  nothing said. After a few seconds with nothing happening they say so, and how
  to get out, the row keeps the name to copy, and its **Cancel** and Esc work.
  Obsidian's question about links, and the time it takes to update a much used
  symbol's notes, don't count
  ([#201](https://github.com/viell-dev/slop-inkline/issues/201)).
- **Flat ends** only ever cuts along a row. An end running more along the row
  than across it is no longer cut along a column, which took a corner out of it,
  and stays round, so that a line drawn along the baseline stays whole
  ([#168](https://github.com/viell-dev/slop-inkline/issues/168)).
- A symbol saved while its note had gone to Reading view reaches the note. Its
  embed went into the editor that Reading view keeps out of sight and was lost,
  which left the symbol's file with nothing showing it
  ([#170](https://github.com/viell-dev/slop-inkline/issues/170)).
- A symbol saved into a note that is closed or in Reading view finds its place
  when the file's line endings differ from those the place was taken with, in
  either direction, rather than going at the end of the note. The file keeps its
  own line endings, and a symbol that does go at the end uses them too
  ([#174](https://github.com/viell-dev/slop-inkline/pull/174)).
- A symbol renamed just after it went in no longer spoils a note that holds
  other unsaved text. Its embed could get the new name twice, or part of it at
  the start of the note, and the text could go from the editor. The embed now
  takes the new name once, with the link updates on or off, in one pane or two,
  and in a table cell in Live Preview
  ([#174](https://github.com/viell-dev/slop-inkline/pull/174),
  [#180](https://github.com/viell-dev/slop-inkline/issues/180)).
- A rename no longer lets Obsidian write the new link over other text, which was
  lost for good. It happened when a note embedding the symbol saved itself while
  Obsidian's question about the links was open. Every rename, from the editor or
  the library, now saves the open notes first, and is refused with nothing
  changed if one cannot be saved. Text that reaches a note during the question,
  from another window or a plugin, stays exposed, as with any file in Obsidian
  ([#182](https://github.com/viell-dev/slop-inkline/issues/182)).
- The symbol library draws 100 symbols at a time, with **Show more** for the
  next 100, so that typing in its filter stays quick in a vault of thousands of
  them, where each key took seconds
  ([#189](https://github.com/viell-dev/slop-inkline/issues/189)).
- A long name no longer runs off the symbol library and gives it a horizontal
  scroll bar. It wraps onto a second line and then shortens, as a long folder
  shortens, and a tooltip on the row has the whole of both. A long note name
  listed under a symbol wraps too
  ([#175](https://github.com/viell-dev/slop-inkline/issues/175)).
- A very long name with no spaces breaks within its row in the symbol lists,
  rather than giving the list a sideways scroll bar
  ([#178](https://github.com/viell-dev/slop-inkline/issues/178)).
- The editor keeps the keyboard when **Edit symbol** is chosen from a menu
  before Obsidian has finished opening it. That menu could go on to take every
  key though it had gone from the screen: the editor's shortcuts did nothing,
  the first Escape left the editor open and moved the focus to the name field,
  and a menu that took the keyboard just before the editor opened held the
  note's arrow keys once the editor closed
  ([#78](https://github.com/viell-dev/slop-inkline/issues/78)).
- A flat-ended stroke whose only ink in the line came from the part drawn again
  at its cut end was left out when saving, which could save a blank symbol.
- A picture with an orientation in its metadata is no longer turned on opening,
  and turned again in notes. Saving a symbol drops that metadata.
- A file with a damaged chunk that the image does not depend on opens as it
  shows, and one with a critical chunk that PNG does not define does not open.
- A symbol whose image data is damaged opens if its strokes are whole, and
  saving it draws the image again.
- A large picture drawn smaller keeps its thin lines when saved, whatever its
  size, as each saved pixel is now the exact mean of the pixels it covers.
- A stroke that turns through almost exactly a right angle keeps its shape when
  saving's crop or the arrow keys shift it. Rounding used to depend on where the
  stroke lay, so that adding a mark elsewhere could redraw it pixels away.
- A line whose far end you erased keeps its pixels when an edit moves saving's
  crop. The line runs past the image's edge, and the browser drew its curve a
  little differently wherever the crop put that edge, so that about half of such
  saves changed some of its pixels
  ([#186](https://github.com/viell-dev/slop-inkline/issues/186)).
- A stroke that repeats a point hundreds of times keeps its end, and saving such
  a symbol no longer cuts most of it off. Inkline does not draw such a stroke,
  but another program could write one.
- A symbol whose base layer has incomplete or wrong image data, which only a
  faulty program writes, does not open in any supported Obsidian. One version
  used to open it with the missing rows empty, and the next save kept them so.
- A picture with so many metadata chunks that adding the strokes would take it
  past the 65,536 Inkline reads is not saved, and stays as it was. Saving used
  to write a symbol that then would not open.
- A file is a symbol only if its name ends in the ASCII letters of `.ink.png`,
  in any case. A letter that only lowercases to one of them, such as the Kelvin
  sign, no longer counts.
- **Keep mine** keeps your drawing and no more. A save after it used to write
  back the text and other carried chunks the file had when the editor opened,
  which dropped any that the change on disk had added.
- Saving a symbol with a large base layer no longer freezes Obsidian. Near the
  format's limit that took four to five seconds with nothing painting or taking
  input. It now takes two or three, and Obsidian keeps answering, apart from a
  pause of up to about a quarter of a second just after you ask to save. What
  files hold has not changed
  ([#200](https://github.com/viell-dev/slop-inkline/issues/200)).
- Opening a symbol with a large base layer no longer freezes Obsidian. Near the
  format's limit that took three seconds or more with nothing painting or taking
  input. It now takes one or two, Obsidian keeps answering, and a notice says
  that it is opening. Asking again opens it once, asking for another symbol
  opens that one, and it does not come up over a window opened meanwhile. A
  picture with no record opens the same way. What a file reads as has not
  changed ([#202](https://github.com/viell-dev/slop-inkline/issues/202)).
- **Copy from** no longer takes the place of a drawing that a save or a question
  came to while the other symbol was being read, where **Save** could have saved
  the copy in the drawing's stead. The status line says it was not copied.
  **Reload** asks again if you drew or typed while it read the file
  ([#202](https://github.com/viell-dev/slop-inkline/issues/202)).

## 0.9.1 - 2026-11-06

This is the second beta of 1.0.0. It clears the work left after 0.9.0, and the
owner's test moves to it, in
[#150](https://github.com/viell-dev/slop-inkline/issues/150). The file format
has not changed.

### Added

- Right-clicking a symbol now offers **Edit symbol** in the menus that had none:
  Obsidian's menus for a callout or a table in Live Preview, and the canvas's
  menus for a text card, a note, or several selected cards. Each menu keeps its
  own items. A focused card keeps showing the symbol's menu on the symbol, with
  the card's beside it
  ([#40](https://github.com/viell-dev/slop-inkline/issues/40)).
- The
  [install guide](https://viell-dev.github.io/slop-inkline/install#install-with-brat)
  now describes BRAT as an optional way to install and update Inkline. The
  manual ZIP stays the main route, and nothing needs BRAT. It installs from the
  same GitHub releases, and its **latest** choice follows pre-releases too.

### Fixed

- The command **Inkline: Edit symbol** works in a canvas text card's own editor,
  where it was not offered
  ([#40](https://github.com/viell-dev/slop-inkline/issues/40)).
- A symbol added in a canvas text card's own editor shows as a character at
  once, rather than as a large picture until the editor was opened again, and
  that editor follows the symbol size and colour settings
  ([#40](https://github.com/viell-dev/slop-inkline/issues/40)).
- **Make ink**'s ink no longer comes back for a moment as the slider moves away
  from it, as it could wherever the contrast at the threshold jumped from one
  level to the next. No edge gets softer for it; near the slider's ends, some
  get sharper ([#160](https://github.com/viell-dev/slop-inkline/issues/160)).

### Changed

- The editor keeps up with very long drawings. It adds a pen stroke to what it
  has already measured and drawn rather than starting over, and an eraser stroke
  to what it has drawn: on a drawing of 1,000 dots, the pause after a pen stroke
  falls from about 130 ms to about 10 ms, and after an eraser stroke, or a pen
  stroke past the left end of the image, to about half. Drawing past the end of
  the image no longer draws the preview again each frame, which took over 30 ms
  a frame. Undo and moving the drawing still take as long as before
  ([#115](https://github.com/viell-dev/slop-inkline/issues/115)).
- A pre-release's version no longer reaches the repository's `manifest.json`, so
  that it can never be offered to everyone once Inkline is in Obsidian's
  community directory. Each release's own `manifest.json` and install ZIP still
  name its version, and installing by hand or with BRAT works as before. See
  [the release guide](https://github.com/viell-dev/slop-inkline/blob/main/RELEASING.md#where-a-version-is-recorded).
- A release is refused unless its version is higher than every published one,
  both in SemVer's order and in the number-only order Obsidian uses.

## 0.9.0 - 2026-11-05

This is the first beta of 1.0.0, the first public release, following the owner's
review of 0.3.0-alpha.8
([review](https://github.com/viell-dev/slop-inkline/issues/126)). Its features
are complete; fixes and polish follow. The owner is asked to try it in
[#150](https://github.com/viell-dev/slop-inkline/issues/150).

From this release on, versions are plain numbers: an odd minor version, as
0.9.0, is a pre-release, and an even one, as 1.0.0, a public release. Obsidian
compares versions number by number, so a suffix such as `-rc.1` would have kept
anyone who installed a candidate from being offered the release
([version scheme](https://github.com/viell-dev/slop-inkline/issues/141)). 0.9.0
sorts above every earlier release.

The file format is still a draft until 1.0.0. Polygons saved by 0.3.0-alpha.7 or
alpha.8 with flat ends show their stored pixels, and draw their ends square if
you edit them. Symbols drawn on the grid by earlier releases can sit up to a
sixteenth of a pixel per column off the grid when opened again, as its column
spacing is now an even number of the file's units.

### Added

- **Up** and **Down**, and the up and down arrow keys, move the whole drawing by
  a pixel, or by a grid cell's width with Shift, so that a shape drawn against a
  line can sit on it. One Undo takes back moves made in a row.
- **Flat ends** (T) turns the flat ends of strokes on the grid on and off, and a
  new editor starts with it off, so that a stroke keeps its round ends unless
  you ask for them cut. **Next** keeps it. From 0.3.0-alpha.5 to alpha.8, every
  stroke drawn on the grid was cut.

### Fixed

- A polygon that ended near one of its own sides lost ink from that side.
  Polygons are no longer cut at all: an open polygon's ends stay square on the
  grid, as they are off it. A polygon saved by 0.3.0-alpha.7 or alpha.8 shows
  its stored pixels, and loses its flat ends if you edit it.
- A freehand stroke with Flat ends on could be cut along the wrong grid line,
  when it ended in a short sideways hook or snapped sideways to a grid point at
  either end. The way it runs is now judged over a longer stretch of what you
  drew. A stroke that ends on the grid point it started on is no longer cut.
- `main.js` now carries the licence notice of perfect-freehand, which it
  bundles, and the README credits it. Earlier releases left the notice out.
- A shape drawn with the eraser, with Ellipse or Polygon, can now be seen while
  it is drawn: it is tinted over the drawing, even where there is no ink to take
  away, and the tint isn't part of the symbol.
- Keep the edges of **Make ink** sharp on a dim picture, such as a dark
  screenshot of a game
  ([dim screenshots](https://github.com/viell-dev/slop-inkline/issues/135)). The
  ink's edge now narrows with the contrast between the two sides of the
  threshold; its fixed width spanned most of the levels of such a picture, and
  left its edges as soft as they were. A picture whose ink and ground are mostly
  pure black and white makes the same ink as before; other pictures, such as
  screenshots of small text, get slightly sharper edges. A picture with any
  transparency keeps the whole ramp, and its soft edges. Symbols made before
  keep their ink; make ink of the picture again to sharpen one.

### Changed

- **Fill** is now **Toggle fill**, with a new icon, as it is a switch for the
  shapes drawn next and not a paint bucket to click a shape with.
- The toolbar has three rows: the drawing tools; the brush sizes, Undo, Redo and
  Clear; then the view and saving. Zoom keeps them all in view, growing less
  tall in a window too short for it.
- **Next** has the same colour as **Save**, and **Fit**'s tooltip says what it
  does.
- **Copy from** shows each symbol's picture beside its name, as the list of
  symbols to insert does.
- The Grid size slider shows only its number, which had wrapped onto two lines
  with its unit, and the guide settings say "shown in purple" and so on rather
  than "by default", as the colours aren't a choice there.
- **Zoom** doubles the grid as well as the drawing: while zoomed it has twice as
  many cells each way, so the default 5 cells across the x-height become 10.
  Every point of the usual grid stays a point of the finer one, so a drawing
  started in either view lines up in the other, and the usual grid comes back
  where it was, however much was drawn while zoomed. **Grid size** keeps its
  range, and saved symbols are not affected. To keep the finer grid on whole
  file units, column spacing is now an even number of them, which moves it by at
  most 1/16 pixel.
- Simplify documentation navigation and maintenance guidance, clarify the draft
  format's verification limits, and make the existing stable-publication hold
  explicit in the release guide.

## 0.3.0-alpha.8 - 2026-10-29

This alpha fills the shapes from the 0.1.1-rc.1 feedback
([filled shapes](https://github.com/viell-dev/slop-inkline/issues/122)), which
the [shape tools](https://github.com/viell-dev/slop-inkline/issues/73) left
open.

### Added

- **Fill** (B) in the editor draws ellipses, and polygons closed on their first
  corner, solid: shapes such as ● ▲ ■ ◆ with the pen, and holes of their shape
  with the eraser. A filled shape's edges run through its corners, so on the
  grid it sits within its lines, whatever the brush size. It works with Ellipse
  and Polygon, and **Next** keeps it. Symbols with filled shapes record them in
  a new optional stroke `fill` field; earlier versions show them as saved, but
  draw an outline instead if they edit the symbol.

### Fixed

- **Fit** and the image's edges shown while drawing reach as far as a polygon's
  sharp corners, which could reach past them.

## 0.3.0-alpha.7 - 2026-10-29

This alpha completes the shape tools from the 0.1.1-rc.1 feedback
([shape tools](https://github.com/viell-dev/slop-inkline/issues/73)) with shapes
that have straight sides and sharp corners, which the owner asked for with a
lightning bolt as the example.

### Added

- **Polygon** (Y) in the editor draws shapes with straight sides and sharp
  corners, such as triangles, rectangles, and lightning bolts: click each
  corner, then click the first corner again to close the shape, or the last
  corner, or press Enter, to leave it open. Undo takes back a corner and Esc
  drops the shape. On the grid, corners snap to it and an open shape's ends stop
  flush with the grid line. Symbols with polygons record them in a new optional
  stroke `kind` field; earlier versions show them as saved, but draw a polygon
  as a smoothed stroke through its corners if they edit the symbol.

## 0.3.0-alpha.6 - 2026-10-28

This alpha brings the first of the shape tools from the 0.1.1-rc.1 feedback
([shape tools](https://github.com/viell-dev/slop-inkline/issues/73)); the
straight-sided shapes with sharp corners follow. Public stable publication
remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Added

- **Ellipse** (O) in the editor makes dragging draw an ellipse across the box
  dragged, with the pen or the eraser at its brush size; hold Shift for a
  circle. On the grid, the box's corners snap to it, a circle's along its longer
  side. Press it again to draw freehand; **Next** keeps it on. An ellipse is an
  ordinary stroke in the file.

## 0.3.0-alpha.5 - 2026-10-28

This alpha follows the owner's comment that a stroke drawn to a grid line spills
past it in a round end, to be erased by hand
([flat ends](https://github.com/viell-dev/slop-inkline/issues/117)), and the
independent review of 0.3.0-alpha.4, which found the pressed buttons' text hard
to read ([contrast](https://github.com/viell-dev/slop-inkline/issues/118)).
Public stable publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Changed

- With the grid on, a stroke's ends stop flush with the grid line they lie on,
  instead of rounding past it: a row for a stroke that comes in at 45° or
  steeper, as the legs of an A come down to the baseline, and a column for a
  flatter one. Dots, and ends drawn with the grid off, stay round; the eraser is
  cut the same way. Symbols with such strokes record the cuts in a new optional
  `cut` field; earlier versions show them as saved, but draw those ends round
  again if they edit the symbol.

### Fixed

- A pressed editor button, such as the chosen tool, draws its text at 4.5:1 or
  better against its background with Obsidian's accent colours, where the
  default accent gave 3.43:1 in the light theme.

## 0.3.0-alpha.4 - 2026-10-28

This alpha follows the 0.1.1-rc.1 suggestion of familiar drawing-tool icons on
the editor's buttons
([icons](https://github.com/viell-dev/slop-inkline/issues/74)). Public stable
publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Added

- The editor's buttons show an icon from Obsidian's own set beside their names,
  by default. **Editor buttons** in the settings chooses **Icons and text**,
  **Icons only**, which keeps the toolbar to one row in a wide editor, or **Text
  only**, as before. The brush sizes keep their letters, and the bar that Make
  ink opens keeps its words. Under every choice, tooltips and screen readers
  give each button's name, and its shortcut where it has one.

## 0.3.0-alpha.3 - 2026-10-28

This alpha follows the 0.1.1-rc.2 report that detailed symbols are hard to draw
in the wide, shallow drawing area
([zoom](https://github.com/viell-dev/slop-inkline/issues/87)). Public stable
publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Added

- **Zoom** (Z) in the editor shows the drawing twice as large in a taller
  drawing area, for fine detail, as far as the window has room. The wheel or the
  left and right arrow keys move along the drawing; Fit centres it; Next keeps
  the zoom. Saved symbols stay the same size in notes.

## 0.3.0-alpha.2 - 2026-10-28

This alpha follows the owner's request for a button that opens a picture to
trace over
([choose picture](https://github.com/viell-dev/slop-inkline/issues/110)). Public
stable publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Added

- **Choose picture…** in the editor's picture bar opens your system's file
  dialog, which reaches files in the vault and outside it, and traces the
  picture you choose as a pasted one is. The bar's hint now reads "Paste, drop,
  or choose a picture to trace over it."

## 0.3.0-alpha.1 - 2026-10-28

This alpha follows the 0.1.1-rc.2 report that saving an edited symbol changed it
in every note without a choice
([save choices](https://github.com/viell-dev/slop-inkline/issues/85)).
Pre-releases are now named as alphas, as their features and file format can
still change; the version moves to 0.3.0 so that it comes after 0.2.0-rc.1.
Public stable publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Changed

- Releases are alphas for now, and until the first stable release the
  [file format](https://viell-dev.github.io/slop-inkline/file-format#versions)
  is a draft: a later alpha may change what symbol files hold, and need not open
  files an earlier one saved. The changelog says when that happens; this alpha
  opens every file the earlier releases saved.

### Added

- Saving a changed symbol that your notes use more than once asks first whether
  to **Replace** it everywhere, or to keep editing. Closing with unsaved changes
  asks the same in one question, with Discard. For a variant that leaves the
  symbol as it is, start a new symbol with **Copy from**.

## 0.2.0-rc.1 - 2026-10-28

This candidate follows the rc.2 report that the grid met the baseline but none
of the font's other lines, and could be finer
([grid](https://github.com/viell-dev/slop-inkline/issues/84)). Candidates now
number from 0.2.0, as the 0.1.1 candidates since rc.2 have added features as
well as fixes. Public stable publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Changed

- The editor's grid is laid out on your note's font: its rows pass through the
  baseline and each guide line chosen in the settings, and divide the space
  between two lines evenly, so that strokes can start and end on the x-height
  and cap height as well as the baseline. It is finer by default, with 5 cells
  across the x-height where 1/8 em gave just over 4 in a font such as Inter.
  Shift with an arrow key moves a picture by one column of this grid.

### Added

- A **Grid size** setting chooses how many grid cells span the x-height, from 2
  to 10.

## 0.1.1-rc.10 - 2026-10-27

This candidate follows the rc.1 report that the drawing guides were hard to tell
apart and could only be shown or hidden together
([guides](https://github.com/viell-dev/slop-inkline/issues/72)). Public stable
publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Added

- Each guide line has a colour of its own, from your theme: ascender purple, cap
  height blue, x-height green, baseline orange, and descender pink, named in
  Help and the settings. Light themes draw the green and orange darker, for
  contrast. A CSS snippet can change them.
- A **Guides** group in the settings turns each font line on or off. The setting
  that shows guides in a new editor is now **Show in a new editor**, in the same
  group; G still shows or hides the chosen lines.

## 0.1.1-rc.9 - 2026-10-27

This candidate follows the rc.2 report that new symbols land in the vault's top
folder ([symbol folder](https://github.com/viell-dev/slop-inkline/issues/86)).
Public stable publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Added

- A **Symbol folder** setting names a folder in the vault for new symbols, such
  as `Symbols`. Inkline makes it, with any folders it is in, when it saves the
  first symbol there. Empty, the default, keeps them where Obsidian puts a
  note's new attachments. Symbols already in the vault stay where they are.

## 0.1.1-rc.8 - 2026-10-27

This candidate narrows Inkline to the setup it is built and tested for, as the
owner decided in [#101](https://github.com/viell-dev/slop-inkline/issues/101):
desktop Obsidian with a mouse or a trackpad. The pen-device support it removes
is kept on the
[pen-input branch](https://github.com/viell-dev/slop-inkline/tree/pen-input).
Public stable publication remains on hold, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Removed

- Pen pressure, a pen's eraser end, palm rejection, and the **Pen pressure**
  setting. A drawing tablet's pen or a touchscreen now draws as a mouse does,
  one pointer at a time, at the brush's width. Symbols drawn with pressure in
  earlier versions keep it and look the same, and saving them again leaves those
  strokes as they are.

## 0.1.1-rc.7 - 2026-10-27

This candidate follows the rc.2 report that the brush sizes did not match the
weight of text
([pen weights](https://github.com/viell-dev/slop-inkline/issues/88)). No human
check is requested for this candidate; comfort feedback is welcome. Public
stable publication remains on hold, and a human pass covering these sizes is
required before any stable release, as the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) records.

### Changed

- Match the brush sizes to the weight of text. **M** now draws about as thick as
  regular text and **L** near bold text, where M was about 1.4 times as heavy as
  text. **S** is about half the weight of text, for fine detail, and **XL**
  heavier still. Each size is three quarters of what it was, for the Pen and the
  Eraser alike; the keys, labels and the default size are unchanged. Strokes
  already drawn keep their width, so new strokes added to an older symbol can
  look lighter than its earlier ones of the same size.

## 0.1.1-rc.6 - 2026-10-27

This candidate follows the rc.3 report that **Make ink** gave a symbol blurry
edges
([automatic conversion softness](https://github.com/viell-dev/slop-inkline/issues/92)).
The rc.5 brush circle is unchanged, and no further human check is needed for
this objective pixel fix. Public stable publication remains on hold, with the
earlier [workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5)
tracked separately.

### Fixed

- Keep the edges of **Make ink** sharp when the picture is shown larger than its
  own pixels, such as a small screenshot scaled up to a capital's height. The
  picture is sampled at the drawing's finer resolution before the threshold
  applies, rather than each thresholded pixel being enlarged, which spread every
  edge across several pixels. Symbols made before keep their ink; make ink of
  the picture again to sharpen one. A picture with transparency still keeps the
  soft edges of that transparency
  ([#96](https://github.com/viell-dev/slop-inkline/issues/96)).

## 0.1.1-rc.5 - 2026-10-27

The rc.4 report confirmed that the brush cursor's shape stays fixed, but its
white halo looked too heavy on dark backgrounds. This candidate addresses that
[contrast feedback](https://github.com/viell-dev/slop-inkline/issues/90), with
automated pixel checks and screenshot review. Further comfort feedback is
welcome; it does not block continued prereleases. Public stable publication
remains on hold, with the earlier
[workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5) and
[automatic conversion softness](https://github.com/viell-dev/slop-inkline/issues/92)
tracked separately.

### Fixed

- Keep the brush circle and centre dot thin on both themes and over ink or
  tracing pictures. Their colour adapts to the background without the extra
  white halo, preserving the fixed shape and selected brush size.

## 0.1.1-rc.4 - 2026-10-27

This candidate follows the
[rc.3 cursor report and focused retest](https://github.com/viell-dev/slop-inkline/issues/90).
The remaining practical checks passed; the changed cursor still needs a focused
human pass. Public stable publication remains on hold.
[Automatic conversion softness](https://github.com/viell-dev/slop-inkline/issues/92)
is tracked separately, alongside the earlier
[drawing-workflow feedback](https://github.com/viell-dev/slop-inkline/issues/5).

### Fixed

- Keep the brush cursor's shape fixed during movement. A bitmap replaces the
  repainted outline, with the selected brush diameter at the current zoom and
  display scale. Its black ring, centre dot and white halo remain visible on
  both themes and tracing pictures; a crosshair provides a visible fallback.

## 0.1.1-rc.3 - 2026-10-26

This candidate has a focused
[brush-cursor test request](https://github.com/viell-dev/slop-inkline/issues/90).
The previous candidate's practical pass is complete.
[Grid alignment](https://github.com/viell-dev/slop-inkline/issues/84),
[save choices](https://github.com/viell-dev/slop-inkline/issues/85),
[attachment folders](https://github.com/viell-dev/slop-inkline/issues/86),
[editing zoom](https://github.com/viell-dev/slop-inkline/issues/87) and
[pen weights](https://github.com/viell-dev/slop-inkline/issues/88) remain
tracked for later candidates.

### Fixed

- Use one brush ring with a centre dot while drawing, removing the competing
  system crosshair. Restore the ordinary cursor when the brush indicator is
  hidden, and keep the grab cursor when moving a tracing picture.

## 0.1.1-rc.2 - 2026-10-26

### Added

- A circle showing the mouse or pen brush's nominal size, scaled with the
  drawing area. Pen pressure can change the stroke width.
- A Help button with a built-in quick start and explanations of the guides.
- Separate Pen and Eraser sizes while the editor is open and through Next. Each
  newly opened editor starts both at the configured default size.

### Fixed

- Refresh existing symbol instances after their file changes, without reopening
  the note, in both text-colour and stored-grey display modes.
- Keep the editor's close control clear of the symbol name in both themes.
- Remove the drawing area's redundant hover tooltip, keeping its accessible
  name.

## 0.1.1-rc.1 - 2026-10-25

### Added

- A versioned install ZIP that extracts directly into `.obsidian/plugins/`, with
  the same three plugin files as the loose release assets. Both forms have
  checksums and verified build provenance.

### Changed

- Manual installation and updates are the documented path, without a separate
  installer plugin. The guide includes the expected directory layout and how to
  preserve preferences and drawings during updates.
- Release candidates have explicit SemVer prerelease versions. The published
  `0.1.0` tag and assets remain unchanged.
- Documentation corrections deploy from `main` with their build commit recorded
  on every page.

## 0.1.0 - 2026-10-24

### Added

- Native PDF export shows symbols inline with the text, preserving size,
  baseline, colour preferences, and explicit embed sizes.
- **Rename** in the symbol library edits a symbol's name directly in its row,
  using the same name rules as its drawing editor and Obsidian's link updates.
  Enter or Save applies it; Esc or Cancel keeps the old name. Errors keep the
  entered name for correction or retry. Renaming leaves the PNG bytes as they
  are and refuses a file deleted and replaced while its name is being edited.
- **Settings → Inkline:** symbol size from 50% to 200% of the usual line height,
  text colour or stored grey, the insert trigger, the starting brush, pen
  pressure, and guides. Size and colour update open notes and popout windows
  immediately, while explicit embed sizes stay as written. Preferences survive
  reloads; read and write failures show a notice, and rapid changes are stored
  in order.
- **Insert symbol**, a command that opens the editor for a new symbol. Draw it
  with a mouse, pen, or finger, and save it with Mod+Enter: Inkline creates the
  file in Obsidian's attachment location and inserts it where the cursor was.
  Nothing is created until the first save.
- **Next**, or Mod+Shift+Enter, in the editor for a new symbol, saves and
  inserts it, then opens a blank editor whose symbol goes right after it, with
  the same tools, so that an inscription of several symbols is copied in one
  pass.
- **Copy from**, or V, in the editor for a new symbol, starts it from a copy of
  another symbol's strokes and base layer, chosen from the vault's symbols, for
  scripts whose symbols share parts. Undo takes the copy back.
- **Tracing** in the editor: paste or drop a picture, such as a screenshot of a
  symbol in a game, and it shows faintly under the drawing, as tall as a capital
  letter, to draw over. It is never saved or kept in drafts. **Move**, or M,
  drags it and scales it with the wheel; the arrow keys and + and − do the same
  from the keyboard. Next takes it on to the next symbol where it was, so that
  an inscription is traced from one screenshot, and **Remove picture** takes it
  away.
- **Make ink**, or I, in the editor, turns the picture being traced into the
  symbol's ink, as its base layer, by a threshold that a slider sets and the
  surface previews; **Light ink** takes a light symbol on a dark or transparent
  ground. Only what the surface shows, across and within the line box's height,
  becomes ink, so that the other symbols of a screenshot stay out. The ink takes
  the place of any base layer the drawing had, and Undo takes it back. Saving,
  or closing and saving, while the preview shows makes that ink first. Copying a
  symbol you can see then needs no drawing at all.
- Symbols show in notes as characters: 1.5 em tall, the default line height,
  standing on the baseline, and in the text's colour, in light and dark themes,
  in Live Preview, Reading view, callouts, tables, embedded notes, hover
  previews, canvas cards, and popout windows. A heading or another line set
  tighter than 1.5 grows to fit. An explicit size, as `![[x.ink.png|24]]` gives,
  is kept and stays on the baseline. A symbol file shown on its own, in its tab
  or as a canvas's image, stays a picture; images from outside the vault and
  other images are left as they are; and with Inkline disabled, symbols show as
  the plain images they are. Hovering a symbol shows its name, or what its
  embed's alias or alt text says, which screen readers read as well; and in Live
  Preview, Obsidian's resize handle and image buttons no longer cover it. A
  plugin's own view of a note shows them as text with the `inkline-text` class,
  as the
  [rendering contract](https://viell-dev.github.io/slop-inkline/rendering)
  describes for theme and plugin authors.
- **Type to insert:** in a note, type `;;` and a few letters of a symbol's name,
  in any script, to choose it from a list with its picture: the best match
  first, then those the note uses most, then the most recently changed. Enter
  puts its embed in place of what was typed; Esc closes the list, and what you
  type after it stays text. Code and front matter show no list. **Insert
  existing symbol**, a command, opens the same list to search.
- **Symbol library:** **Show symbol library**, a command, opens a view of every
  symbol in the vault in the right sidebar, with its picture, its name and
  folder, and how many notes use it, which lists them to open. A filter by name,
  in any letter case, and a choice of folder narrow it. A click inserts a symbol
  at the cursor of the note you were last in, never inside a link or embed, and
  puts the cursor after it, so that symbols clicked in turn follow one another;
  a symbol's menu holds **Edit symbol**, with what Obsidian offers for a link to
  the file.
- **Edit symbol** opens a symbol in the editor again with every stroke, so that
  nothing is lost by editing. It is in a symbol file's menu, in the symbol
  library's menu for a symbol, and in a note: in Live Preview's menu for a
  symbol's picture, except in callouts and tables; in the menu a right-click on
  a symbol shows in Reading view, embedded notes, and popout windows, where
  Obsidian opened its image viewer instead; in the editor's menu on an embed's
  text; and as a command with the cursor on a symbol's embed, outside inline
  code, fenced code, and front matter.
- **Names:** the editor's title is the symbol's name, in any script, which you
  can type when you draw it and change whenever your reading of it changes.
  Characters a file name cannot hold on some system, or that would break a link,
  are left out, as are invisible spaces and the controls that reorder text; the
  joiners and marks that scripts and emoji need stay. A new symbol left unnamed
  takes the next free number in its folder when first saved. A changed name
  renames the file through Obsidian, so that the links to it follow as
  Obsidian's settings say, and the embed just inserted follows too; if the
  rename fails, the drawing is saved and the editor stays open with the name,
  for the next save to try. A name its folder already has, in any letter case,
  one Windows keeps for itself, or one too long for a file name, is refused with
  a notice, and the editor stays open. A symbol keeps a name it was given
  elsewhere, before or while its editor is open, even one Inkline would not
  give. Drafts keep a name typed but not saved.
- The editor's pen, eraser, four brush sizes, undo, redo, and clear, each with
  its shortcut in its tooltip. A pen's eraser end erases, and a palm resting on
  a tablet does not draw, even one that touched it before the pen. A symbol
  wider than the editor's usual view is shown whole, and F fits the drawing in
  view. Shortcuts that would also type, such as single keys and undo, give way
  to a text field that has the focus.
- Holding Shift while drawing makes the stroke straight from where it was when
  Shift went down. A grid of 1/8 em, which Shift+G shows or hides, snaps the
  ends of strokes to it, for scripts built from straight strokes and dots. The
  grid keeps its place on the drawing through saves and in drafts, and for a
  symbol opened again it goes where most of its strokes start and end.
- Guides in the editor at the text font's ascender, cap height, x-height,
  baseline, and descender, measured from the font, and at the ends the saved
  image would have; the Guides button or G shows or hides them.
- A line of text under the drawing shows the symbol at its size in the text, as
  it is drawn.
- The editor asks before closing a drawing with unsaved changes, whether by Esc,
  the close button, or a click outside, and keeps the drawing open when a save
  fails.
- Unsaved changes are kept as a draft in the vault's local storage after each
  finished stroke, undo, redo, or clearing, so that closing Obsidian or a crash
  loses at most a stroke still being drawn, and disabling Inkline loses nothing.
  Opening the same symbol, or a new one in the same note, offers the draft back;
  a draft not restored within 30 days is dropped. If the storage refuses a
  draft, a notice says so, and the last draft kept stays. Restoring the draft of
  a new symbol whose first save was interrupted, or whose embed could not be
  inserted, finishes that save with the file it made, if nothing changed that
  file since, and inserts the embed unless the note already has it.
- The editor follows its symbol's file while it is open. A change made
  elsewhere, by sync, another app, or another editor, reloads a drawing with
  nothing unsaved; otherwise the editor asks whether to reload, which Undo takes
  back, or keep the drawing, which saving then writes over the change. Each save
  checks the file first. A file that this version of Inkline cannot read is
  never saved over, and a deleted symbol is saved again where it was.
- A new symbol goes into the note it was started in, where the cursor was, even
  if that note's tab now shows another note or was closed. If the text around
  that place changed so much that it cannot be found, the symbol is added at the
  end of the note, with a notice. A cursor inside a link, an embed, or a web
  address puts the symbol just after it, so that no link is split; after a bare
  web address, which only a space ends, a space comes first.
