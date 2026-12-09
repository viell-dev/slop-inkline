# Symbols in notes

A symbol in a note is an ordinary image embed of its file, such as
`![[tower.ink.png]]`, which Inkline shows as a character of the text. Inkline
knows a symbol by its file name, which ends in `.ink.png`.

## How symbols show

By default, a symbol is as tall as a line of text, 1.5 times the text's size,
which is Obsidian's default line height, and stands on the baseline like a
letter. It takes the colour of the text around it, in light and dark themes, and
grows with headings and zoom. A line set tighter than that, such as a heading,
grows to fit it.

[Settings](./settings.md) changes the size relative to the text and chooses
whether ink takes the text's colour or shows its stored grey pixels.

This holds in Live Preview, Reading view, callouts, tables, embedded notes,
hover previews, text cards on a canvas, and popout windows.

- A symbol stands on the baseline wherever it falls in the line, and the symbols
  of a line line up with each other. In Obsidian's default 16-pixel text it
  stands exactly on the letters' baseline. At some text sizes, Ink sizes, and
  zoom levels it stands off the letters, by up to about a pixel at 100% zoom and
  up to about two at other zoom levels, as
  [Known limits](./limits.md#in-general) says.
- **An explicit size** that Obsidian's embed syntax gives, as in
  `![[tower.ink.png|24]]`, is kept, and the symbol still stands on the baseline.
  So does a size wider than the space the symbol is in, which Obsidian shrinks
  evenly to fit.
- A symbol wider than the space it is in, as a very wide one can be in a hover
  preview, a table cell, a narrow pane, or a PDF page, shrinks evenly to fit,
  whole and on the baseline, rather than being squeezed sideways. It still takes
  the whole width of that space, so in Live Preview a click beside its ink on
  that line selects the symbol.
- **A line can break before or after any symbol**, as between two words: between
  two symbols with nothing typed between them, and between a symbol and a letter
  written against it. A word joiner, a no-break space, or a narrow no-break
  space between them does not stop it. So a script written without spaces breaks
  between its symbols, and a word written as several symbols can start on one
  line and end on the next. In Reading view, the embeds keep together inside
  `<span style="white-space:nowrap">…</span>`, but Live Preview shows each embed
  there as text, such as `![[sign.ink.png]]`; see
  [Known limits](./limits.md#symbols-in-a-line-of-text).
- **Hovering** a symbol shows its name, or what its embed's alias or alt text
  says; screen readers read it too.
- **A symbol file shown on its own**, in its own tab or as an image on a canvas,
  stays a picture, as do images from outside the vault and every other image.
- In Live Preview, Obsidian's resize handle and image buttons do not cover a
  symbol.

## Insert a new symbol

Run **Inkline: Create and insert ink** in a note in editing view, draw the
symbol, and save it, as [Your first symbol](./start.md) shows. The first save
creates the file in the [Ink folder](./settings.md), or where Obsidian puts the
note's new attachments, under the name you typed or the next free number in that
folder, and inserts the embed, written as your vault writes links. A number that
a note still links to, as to a symbol you deleted, is not free, so that the note
does not show the new symbol in its place.

You can also start one from the [insert trigger](#insert-a-symbol-you-have):
type the trigger and a name that no ink in the vault has, such as `;;moon`, and
choose **Draw moon as a new ink**, the last row of the list that opens. The
editor opens over the note with the name filled in. The first save puts the
ink's embed in place of the trigger and the name, as choosing an ink you have
does. Until then they stay in the note, so closing the editor without saving
leaves them as you typed them, and the list stays closed for them, as after Esc.
A name filled in and left as it is asks nothing as the editor closes; a drawing
does. If the note changed anywhere while you drew, as by sync or another pane,
the trigger and the name stay as they are, since they might then be a copy of
what you typed, and the embed goes beside them as below. If an ink of that name
turns up meanwhile in any folder, as by sync, the save says so and saves
nothing, and you can change the name and save again.

The embed goes where the cursor was when you ran the command:

- into the note the editor was started in, even if that note's tab shows another
  note by then or was closed;
- where the text around that place now is, if the note changed while you drew,
  as by sync or another pane; if that place cannot be found, at the end of the
  note, with a notice that says so;
- just after a link, an embed, or a web address the cursor was in, so that no
  link is split. After a bare web address, which only a space ends, a space
  comes first;
- nowhere, if the note was deleted while you drew, as by sync or on another
  device. The symbol is saved without its embed, a notice says so, and the
  editor closes as after any save, without opening another for **Next**. Insert
  the symbol where you want it as
  [a symbol you have](#insert-a-symbol-you-have). A note put at the deleted
  one's path meanwhile is another note, and is left as it is. If the note is
  deleted after the symbol went in, later saves and renames of the symbol still
  work, and **Next** says that it started no other symbol.

The cursor then lands just after the symbol, as after a typed character, so you
can type on at once, in a table cell in Live Preview too. What you type, paste,
or click as the editor closes keeps its place. Text you had selected stays as it
was. With **Next**, each symbol goes after the one before, in the order you drew
them, and the cursor ends after the last, also when you discard the drawing you
were on. A note that has gone to Reading view meanwhile takes the symbol too,
through its file, which keeps its line endings, Windows ones included.

## Insert a symbol you have

Type the insert trigger, `;;` unless you changed it in the
[settings](./settings.md), and a few letters of a symbol's name, or of one of
its [readings and translations](#readings-and-translations), in any script, to
list the matching symbols with their pictures:

1. The list puts the best match first, then the symbols this note uses most,
   then the most recently changed, and shows up to 50.
2. Enter, Tab, or a click puts the chosen symbol's embed in place of what you
   typed.
3. Esc closes the list, and what you type after it stays text.
4. When no ink has the name you typed, in any letter case, the last row offers
   to draw one under it, as [Insert a new symbol](#insert-a-new-symbol) says.
   With no ink matching, that row is the list's only one, and Enter or Tab
   chooses it; with inks matching, Enter or Tab still takes the best match, and
   the arrow keys or a click reach the row. It is offered for a name as you
   typed it: one without a space, and with nothing a file's name cannot hold,
   such as `:` or a dot at the end. It is not offered in a note's card on a
   canvas, which has no place for the new ink's embed.

Typed with a space, the name must hold what you typed, so that a sentence typed
on after the trigger stops matching. The trigger in code, inline or fenced, and
in front matter lists nothing: it is the note's own text there.

Code is where Reading view shows it. Inline code can run on from an earlier line
of its paragraph, which the editor may not show as code, and the trigger lists
nothing there either, nor in a code block made by indenting lines four spaces or
a tab. A fenced code block in a quote or a list item ends with the quote or the
item, even if it is never closed, so the trigger in the text after it lists
again. A callout's title line is read on its own: inline code in it ends with
the line.

Inline code starts and ends where Reading view finds it. A backtick inside a
wiki link, a link's address, a `%%` comment, math, a web address, or an HTML tag
starts no inline code. Inline code can sit inside emphasis, strikethrough, a
highlight, a link's text, or square brackets, and ends where they do: in
`` **`a** b` `` nothing is code, while in ``**`code`**`` the word is. A tab
after a quote's `>`, or after a list item's marker and a space, makes the line
indented code, unless it goes on in a paragraph. A line without `>` stays in its
quote after any block in it, unless it starts a block that ends the quote, such
as a heading or a list item. The trigger also lists nothing in a block of HTML,
where an embed shows as text, nor in a paragraph too long to read in time, such
as one of a thousand brackets that nothing closes. After a `<code>` or `<pre>`
tag, in any form, `<code/>` included, the trigger lists nothing until the note
closes it with `</code>` or `</pre>`, over blank lines and other blocks too: the
list stays closed in all the text between, even where Reading view shows some of
it as ordinary text. A closing tag counts only where the browser reads it as
one: not inside an HTML comment, a quoted attribute, a `<textarea>` or
`<style>`, a table's cell, or a footnote, and not past eight or more nested
blocks. The trigger lists nothing inside an HTML tag or comment, a `%%` comment,
or inline math either, where an embed shows nothing, nor in the text of a
`<textarea>` or the like. After a comment, tag, or quote that a block of HTML
leaves open, and after a `<script>`, an `<svg>`, or a `<math>`, the trigger
lists nothing in the rest of the note. A few rare notes are still read
otherwise, as [#271](https://github.com/viell-dev/slop-inkline/issues/271)
lists.

The trigger lists nothing in a `$$` math block either, where an embed shows
nothing. A footnote's text is read as Reading view shows it at the note's end,
as a note of its own, so a fence in it makes code. A footnote counts as code
where a `<code>` that the rest of the note leaves open reaches it.

In a list item, a line's indentation counts as Reading view counts it. Under
`1. a` and a blank line, a line of seven spaces is text, not code, as an item
numbered 0 to 9 loses a column more there. When one line of an item is indented
less than the item's text, Reading view takes only that many columns from every
line of the item, before it and after it. Lines that look like text can then be
code, and the trigger lists nothing in them.

A few rare notes are still read otherwise, as
[#435](https://github.com/viell-dev/slop-inkline/issues/435) lists. In some, the
trigger lists nothing where Reading view shows text. In others, it lists where
Reading view shows nothing, as in a link reference definition or a footnote that
the note does not refer to. In rare, unusual layouts, it may still list where
Reading view shows code, though in far fewer notes than before.

**Inkline: Insert existing ink** opens the same list as a search, and inserts
the chosen ink at the cursor. It places the ink as **Inkline: Create and insert
ink** does: just after a link or embed the cursor is inside, so that no link is
split, and beside selected text, which stays. If the note changes while the
search is open, the symbol still goes where the cursor was.

Both find a symbol by a reading or translation whatever its name: with the
default trigger, `;;TA` lists a symbol with the reading `TA`, and a row found
that way says so, under its name, as in `Reading: TA`. A value must hold what
you typed, in any letter case, and with or without its accents; a name still
matches loosely. The best match comes first, name or value, and of the two, the
name.

An accent is a mark on the letters of the Latin or Greek alphabet, or a stress
mark in Cyrillic: `sa` finds `šá`, and typing `šá` asks for those accents. Any
other mark makes another sound, so it counts as part of its letter: `は` does
not find `ば` or `ぱ`, nor `и` find `й`, nor `क` find `कि`, and the vowel points
of Arabic and Hebrew have to be typed to find a value that has them. Korean goes
by its spelling, so `가` finds `각`, which starts with it.

After those matches, both lists also find an ink by pieces of what you typed, in
any order. Typed without a space, the text matches an ink when it splits into
two or three pieces, each found whole in a different word of the ink's name and
of one of its readings or translations at most. A piece at the start of a word
needs two letters or more, and a piece inside a word three or more. For an ink
named `san` with the translation _Singular Abstract Noun Marker_:

- `;;nounsing`, `;;singnoun`, and `;;abnoun` find it by words of its
  translation, in any order;
- `;;bstrnoun` finds it by a piece inside _Abstract_;
- `;;sannoun` finds it by its name and its translation together;
- `;;ns` finds nothing more, as its pieces would be single letters.

These come after every other match: those of fewer pieces first, then those with
more pieces at the start of a word, then those with more in the name. A word is
a run of letters and digits, so a space, a hyphen, or other punctuation ends it,
and a script written without spaces is one word until one of those. A number is
never split: a piece holds all of its digits or none, so `;;glyph4242` finds an
ink named `glyph 4242` but not one named `glyph 4299` by `42` and `42`. Accents
count as in other matches. Text longer than 32 characters is not split.

Each row shows the letters that matched in bold, in its name and in the reading
or translation it was found by, however it was found.

Each list of symbols, the list of drafts too, shows a symbol as tall as a note
does: a line of the note's text, 1.5 times Obsidian's **Font size**, times **Ink
size**, so 24 pixels at the defaults.

These lists, [Copy from](./drawing.md#start-from-a-copy), and the
[list of drafts](./recovery.md#recover-drafts) show each symbol in a column of
its own, centred across it, then a faint line, then its text. The column is at
least as wide as a line is tall, and as wide as the widest symbol in the list,
so the line falls in the same place on every row, and moves when a wider symbol
comes into the list or leaves it. A symbol shows at its size in notes, however
wide; only one too wide to leave room for a few words of text beside it shrinks
to fit. In a right-to-left interface, which Obsidian mirrors, the column is at
the right of the text.

The name, the folder, and the value a row was found by take one line each, cut
off with an ellipsis where they do not fit. A name in a right-to-left script is
cut off at its end, its left. A folder that does not fit shortens in steps:
first the folders between the first and the last go, as in `Scripts/…/Motion`,
then the first too, as in `…/Motion`, and only then is the last cut off, as in
`…/Mot…`. A symbol in the vault's top folder shows _Top folder_, in italics and
a fainter colour, so that it does not read as a folder of that name.

The library shows each symbol on a card of its own, at the same size, as
[Find where a symbol is used](#find-where-a-symbol-is-used) describes.

## Edit a symbol

**Edit ink** opens a saved ink in the editor again, with every stroke as drawn:
in the full editor's tab, or in the quick editor over the note, as **Default
editor mode** in the [settings](./settings.md#editor) chooses. It comes first in
an ink's menu, with a divider under it. When the setting chooses the quick
editor, **Edit ink in full editor** follows it, to open the full editor instead.
They are offered:

- in a symbol file's menu, in the file explorer and on its tab;
- in Live Preview, in Obsidian's menu for the symbol's picture, on right-click;
- in Reading view, embedded notes, and popout windows, in the menu Inkline shows
  on right-click on a symbol, where Obsidian would open its image viewer;
- in the editor's menu on an embed's text;
- in a symbol's menu in the library;
- as the command **Inkline: Edit ink**, with the cursor on a symbol's embed,
  outside code and front matter.

A click on an ink in the file explorer opens it in the full editor, in a tab of
its own, whatever the setting chooses, as a click on a note opens the note. The
tab you were in stays as it was. The explorer marks the ink as it marks an open
note, for as long as its full editor's tab is the active one, so Shift+click
selects from it to another file, and Alt+click, or Option+click on macOS, adds a
file to the selection, as with notes. To open an ink as a picture, click it with
Ctrl or Cmd held, which opens it in a new tab as for any file, or choose **Open
in new tab** or **Open to the right** in its menu. Opening an ink from the file
explorer with the keyboard, as with Enter, opens it as a picture too.

Double-clicking a symbol opens it in the quick editor, over the note, whatever
the setting chooses. With Ctrl held, or Cmd on macOS, a double-click opens it in
the full editor in a new tab instead, as Ctrl/Cmd and a click open a link in a
new tab, and the note stays where it is. Either works where the second click
reaches the symbol:

- in Live Preview, a table in it included, and in popout windows;
- on a canvas, in a card or a note that is not focused, and in a text card's own
  editor.

The first click does what it did before, such as selecting the picture or
focusing the card, and neither Obsidian's image viewer nor the card's text
opens. With Ctrl or Cmd, the first click on a symbol in Live Preview leaves the
note as it was, without selecting the picture, so that the double-click works
whether or not the symbol was selected first. A double-click on any other
picture, or on words, does what Obsidian does with it.

Obsidian's image viewer, which shows a picture at its full size, does not open
on a symbol, which is made to be read at the size of the text around it: not on
a click in Reading view, embedded notes, hover previews, and a focused canvas
card, nor in Live Preview on a click on a symbol already selected, or on Space.
A click there does nothing else, and in Live Preview a symbol a click selected
stays selected. So a double-click opens a symbol in those places too, a selected
one included, and a focused card's text does not open. In a callout in Live
Preview, a click shows the callout as text, so the second click lands elsewhere:
right-click the symbol there for **Edit ink**. Every other picture opens the
viewer, and once Inkline is off, so do symbols. The viewer opened on another
picture still goes through the note's symbols too, as
[Known limits](./limits.md#in-general) says.

A symbol with a large base layer takes a moment to open, and a notice says so.
Obsidian goes on answering meanwhile, so a key you press still reaches the note
until the editor is there. Asking for the same symbol again changes nothing, and
asking for another opens that one instead. If another window opens meanwhile,
such as the command palette, the symbol does not come up over it, and a notice
says to open it again. If you choose **Reload** in the editor and go on drawing
or typing while it reads the file, it asks again. A symbol open in an editor
already, in a tab or over the note, comes forward instead of opening again.

A symbol saved by a version before 0.9.2 opens as a
[picture to draw over](./recovery.md#pictures-without-strokes), without its
strokes, and the editor says why.

Right-clicking a symbol offers Edit ink wherever else the symbol is:

- in a callout or a table in Live Preview, in Obsidian's menu for the block,
  beside its own items;
- on a canvas, in the canvas's menu for a text card or a note that is not
  focused, or for several selected cards, beside its own items;
- in a focused card on a canvas, in the menu Inkline shows, where Obsidian would
  open its image viewer. That menu takes the place of the card's, so right-click
  beside the symbol for the card's menu;
- in a canvas text card's own editor, in the same menus as in a note. The
  command **Inkline: Edit ink** works there too.

Right-clicking anywhere else in a block shows its menu as before.

Saving the edited symbol changes it in every note that shows it. When your notes
use it more than once, the first save of a changed drawing asks first whether to
replace it everywhere;
[Saving and recovery](./recovery.md#changing-a-symbol-used-elsewhere) describes
the question, and how to make a variant instead.

## Names and renames

A symbol's name is its file's name, and can be anything that suits you. How it
is read and what it means go in its
[readings and translations](#readings-and-translations). Rename a symbol in
[its editor](./drawing.md#the-name) or in
[the library](#find-where-a-symbol-is-used).

## Readings and translations

A symbol can record how it is read and what it means, apart from its name. A
**reading** is how it is read aloud, written any way you like: the sign た might
have the reading `TA`. A **translation** is what it means, in words of any
language. Either can hold several values, one to a line, the main one first. The
two lists are separate, so the second reading has nothing to do with the second
translation.

The name stays what your notes link to, so editing a symbol's readings and
translations changes no note and needs no rename, and a symbol can be named
anything while they still find it. A name and a reading that disagree are not a
fault: Inkline never fills one in from the other or keeps them in step, and
renaming a symbol leaves its readings as they are.

- Fill them in while drawing, from
  [beside the name in the editor](./drawing.md#readings-and-translations).
- Change them without opening the editor, from the
  [library](#find-where-a-symbol-is-used). This works on a file the editor will
  not open, such as one whose strokes are damaged.
- Find a symbol by them in
  [the insert trigger's list](#insert-a-symbol-you-have), **Inkline: Insert
  existing ink**, [Copy from](./drawing.md#start-from-a-copy), and the library's
  filter.

The values live in the file, in PNG text chunks that other programs can read, so
they go with a copy of it. Some programs drop them; see
[Without Inkline](./without-inkline.md#editing-them-elsewhere).

## Find where a symbol is used

Run **Inkline: Show ink library** to open **Inks** in the right sidebar. It
shows every ink as a card with its picture, name, folder, and how many notes
link to it. Each note counts once, however often it uses the ink. Inks are
ordered by folder, the top folder first, then by name, with numbers in order.

- Type part of a name, a reading, or a translation in **Filter inks**, in any
  letter case or script, and choose a folder to narrow the list.
- Click an ink's picture to insert it at the cursor in the note you were last
  in. The cursor moves after it and the library keeps the focus, so successive
  clicks write successive symbols. A selection's text is kept; a cursor inside a
  link or embed puts the symbol just after it. Open a note in editing view
  first; a note in Reading view cannot take an insertion.
- Click **Uses (2)**, which counts the notes that use a symbol, to list them,
  then click a note to open it. Ctrl-click, or Cmd-click on macOS, opens a new
  tab.
- Right-click a symbol for its file's menu, including **Edit ink**.
- Choose **Details** on a symbol's card to edit its name, readings, and
  translations there, as [Details](#details) describes.

A card starts with the symbol, as large as it shows in a note's text at the
[Ink size](./settings.md) setting, in a button at least as wide as it is tall; a
wide symbol widens it. Beside the symbol are its name and, under the name, its
folder, a line each. A long name is cut off at its end. A long folder's path
leaves out its middle folders, then all but its last, and only then is cut off.
A symbol in the vault's top folder says _Top folder_, in italics. Hold the
pointer over the symbol for its whole name and folder; **Details** also shows
the whole name. **Uses** and **Details** stand one over the other at the card's
end. At Ink size 200%, they go under the folder, side by side, so that the name
and folder have the card's width beside the larger symbol. Below that, in a
sidebar too narrow for the name to keep room for about a dozen letters beside
them, they go to a row of their own under the symbol and the name, side by side,
and the name and folder stay beside the symbol. Only in a pane narrower still,
or beside a very wide symbol, do the name and folder go under the symbol.

The filters stay at the top of the sidebar while the cards scroll under them.
**Filter inks** and the folder menu share a line, and each takes a line of its
own where the cards put **Uses** and **Details** in a row of their own, so that
the filters and the cards change together. From Ink size 200%, they go on two
lines only when they have too little room.

A symbol's [readings and translations](#readings-and-translations) show on its
card under a line across it, a line for each, which a long list shortens. They
are at the size of Details' labels, with **Readings:** and **Translations:** in
bold; a symbol with none has nothing under its first line. The notes that
**Uses** lists follow them as part of the same list, under a bold **Uses:**, one
to a line with a bullet.

<p>
<img src="./screenshots/library-cards-light.png" width="300" alt="The library in the light theme, with five synthetic symbols, each on a card with its name, Top folder in italics under it, and Uses over Details at the card's end. Under gate, its readings, its translations, and the two notes that use it, under a bold Uses label. Under sun, its readings and translations, under tower its one translation, and under water the note that uses it.">
<img src="./screenshots/library-cards-dark.png" width="300" alt="The same library in the dark theme.">
</p>

- A card the filter found by a value shows it first, in bold, so a match with
  another name is no mystery. While Inkline is still reading the vault's
  symbols, as it does for a few seconds after Obsidian starts in a vault of
  thousands of them, a line says that more may match.
- The list draws 100 symbols at a time, so that typing in the filter stays
  quick. **Show more** adds the next 100.

If a name is refused or a rename fails, the entered name stays for correction or
retry. Save or cancel it before filtering again; the list then catches up with
any files and links that changed while you typed. Renaming changes the file's
name, leaving its drawing's bytes as they are. A symbol deleted and replaced
while its name is being edited cannot rename the replacement.

A rename first saves every open note that holds unsaved text, as
[renaming in the editor](./drawing.md#the-name) does. If a note cannot be saved,
the card says which one, and nothing is renamed.

Saving the notes can take a moment on a slow disk, and Obsidian makes a rename
wait while it indexes notes, such as those just saved, or finishes another
rename. The symbol is checked again once both are done, and Obsidian begins to
move it in that same step. A symbol deleted and replaced meanwhile, or renamed
elsewhere, is not renamed, and nor is one whose new name another symbol has
taken meanwhile. The card says why and keeps the name you typed, and **Save**
tries again, from the name the symbol has now. A symbol renamed elsewhere keeps
the links that rename left: Obsidian's file explorer updates them as its
settings say, but a rename by sync or another app leaves notes embedding the old
name. A change that reaches the file at the very moment Obsidian moves it, such
as one by another app, is not refused but reported: the card says what happened
and where the symbol is, as
[the limits](./limits.md#a-file-changed-as-obsidian-renames-it) describe. A
symbol that has changed in one of those ways by the time the rename starts, as
while Details wrote its readings and translations, is refused at once, before
any note is saved.

A rename can take a while in a much used symbol, as Obsidian updates each note
that links to it, and for as long as you take over any rename's question about
links. Neither is a problem, and the card says nothing of them. If it stops, as
on a drive that stops answering, the card says so after a few seconds, and
**Cancel** or Esc close it; see
[what is kept](./limits.md#a-file-written-at-the-moment-inkline-saves).

The list follows files and their links as they change. Obsidian's backlinks for
the symbol file also list the notes that link to it.

Keep the library in a sidebar to insert into a note. If its tab is dragged into
the main area, return it to a sidebar before inserting.

### Details

**Details** on a symbol's card opens its name, readings, and translations
together there, with the name selected and the readings and translations one
value to a line. **Save**, Enter in the name, or Ctrl+Enter, or Cmd+Enter on
macOS, in any field, saves what you changed. Esc or **Cancel** keeps everything
as it was, and Save with nothing changed only closes it. One card is edited at a
time. An empty name keeps the old one, and the same name rules apply as in the
drawing editor. Spaces around a value and blank lines are left out.

The readings and translations fields grow and shrink with what they hold, from
two lines to eight, and scroll past that. Drag a field's corner to give it a
height of its own, which it then keeps. While one card's Details is open, the
other cards' **Uses** and **Details** buttons, and **Show more**, are
unavailable until you save or cancel it; a click on one does nothing. Clicking a
symbol still inserts it, and a note listed under a card still opens.

The card's first line, with its symbol and buttons, stays at its top while
Details is open, and the fields take the place of the readings, translations,
and notes listed under them, which show again once it closes. Its symbol still
inserts it, and shows its file's menu on a right-click, and its **Uses** waits
with the other cards'. Its **Details** shows pressed, and closes Details as
**Cancel** does.

<p>
<img src="./screenshots/library-details-light.png" width="300" alt="The library in the light theme with sun's Details open. Sun's picture, name, Uses button, and pressed Details button stay at the top of its card, and under them its name, selected, its four readings in a field four lines high, and its two translations. Sun's Uses and the other cards' Uses and Details buttons are dimmed.">
<img src="./screenshots/library-details-dark.png" width="300" alt="The same Details form in the dark theme.">
</p>

One Save writes the readings and translations first, changing the file's text
and nothing else: its drawing's bytes stay as they are, and no note is touched.
It then renames the symbol through Obsidian, so that links follow according to
Obsidian's link settings. A name or a list that would be refused, such as a name
another symbol in the folder has, or a list over 4,096 bytes, is refused before
anything is written, and everything you typed stays to correct.

- If the readings and translations cannot be written, nothing is renamed. The
  card says why, and keeps the name and the text you typed.
- If the rename fails after they were written, the card says that they are saved
  and why the name is not, and keeps the name you typed: **Save** then tries
  only the name again. So it does if the symbol is renamed elsewhere, as by
  sync, while they are written: it is not renamed again, and **Save** renames it
  from the name it has then.
- A save left with **Cancel** or Esc while the readings and translations wait to
  be written renames nothing, even if they are still written. One left while the
  rename waits keeps them saved, and a notice says so. A rename that Obsidian
  has already begun can still finish, as
  [the limits](./limits.md#a-file-written-at-the-moment-inkline-saves) say.

If the file changes while its Details is open, as by sync, a field you have not
typed in follows it. One you have typed in keeps your text, and a line says what
saving will replace. A name you have not changed follows a rename elsewhere, so
that saving the readings and translations keeps that name. On a file whose
readings and translations cannot be read when Details opens, their fields stay
closed, and the name can still change. The card says why they are closed for as
long as they are, above what a save said, as when a name is refused, and so it
does when the file stops being readable while Details is open. When a save
leaves Details open, as one that found the file changed does, a change that came
while it ran is taken in once it ends; if that closes the fields, the focus goes
to the name.

## Export a note to PDF

Run Obsidian's **Export to PDF** command while the note is open, choose its
export options, and save the PDF. Symbols keep their size, baseline, and colour
preference, including explicit embed sizes. Obsidian uses its light print theme
for the exported note, even when you read it in a dark theme.

Physical printer output has not been checked; the automated checks cover native
PDF export on Linux and the resulting document's pixels and layout.

In text colour, each symbol prints from a copy of its own pixels in the colour
its text prints in, the way a symbol in stored colour prints. Exporting waits
for the copies while they are being made. A symbol whose copy has got no further
for ten seconds, or cannot be made, prints without one, and some PDF viewers,
Obsidian's own PDF view among them, can then draw a faint one-pixel line along
an edge of its box at some zoom levels. The line comes from how the browser
Obsidian is built on writes a symbol's colour into the PDF, not from a mark in
the symbol, and it was not seen when the PDF was drawn at 300 dots per inch or
more ([#255](https://github.com/viell-dev/slop-inkline/issues/255)).
