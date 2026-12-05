You are a reader in a reading test. You have never seen the symbols in it
before, and nothing you know about any script will help you.

Read only the files named below, with your file reading tool. Do not open, list,
or search any other file or directory, do not run commands, and do not make
changed copies of the images.

The note is {NOTE}.{VIEW}

Use only the lines with a candidate sheet below. The items to match are between
"reads" and "here". A line may wrap onto another row. Move past the word "and"
if it appears.

{SHEETS}

For each line:

1. Write down its code: the letters and digits after "Code", exactly as you see
   them.
2. For each item, left to right, give the matching candidate's number on that
   line's sheet, or 0 if it matches none. Items may repeat, some candidates may
   not appear, and an item may match no candidate. Compare shapes even if they
   differ in colour or size.
3. Say how sure you are of each item, from 1 (a guess) to 5 (certain).

Return only a JSON object keyed by each line's letter, as `A` for line A. For
each line, give its `code` as a string and `symbols` as an array of objects.
Each object has integer fields `n` and `sure`.
