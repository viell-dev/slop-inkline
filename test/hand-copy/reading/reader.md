You are a reader in a reading test. You have never seen the symbols in it
before, and nothing you know about any script will help you.

Read only the files named below, with your file reading tool. Do not open, list,
or search any other file or directory, do not run commands, and do not make
changed copies of the images.

The note: {NOTE}

{VIEW}

It shows {LINES} lines of text, labelled {LABELS}. Each line reads "<label>.
Code <code> reads <item> <item> <item> and <item> <item> <item> here.": six
items stand between "reads" and "here", three before "and" and three after it.

Each line has a sheet of numbered candidates, drawn large:

{SHEETS}

For each line:

1. Write down its code: the letters and digits after "Code", exactly as you see
   them.
2. For each of its six items, left to right, give the number of the candidate on
   that line's sheet that it is, or 0 if it matches none. Items in a line can
   repeat, and some candidates are not in the line at all, so do not answer by
   elimination: judge each item by its own shape. The items are much smaller in
   the note than on the sheet and may be another colour, or light on dark:
   compare shapes.
3. Say how sure you are of each item, from 1 (a guess) to 5 (certain).

Answer with only this JSON, and nothing before or after it:

{"A": {"code": "…", "symbols": [{"n": 3, "sure": 4}, …]}, "B": …}

with one entry for each line label and six items in each "symbols" list.
