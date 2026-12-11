# Security policy

Report a suspected vulnerability through
[GitHub's private vulnerability reporting](https://github.com/viell-dev/slop-inkline/security/advisories/new),
with the Inkline and Obsidian versions and a minimal synthetic example, such as
a crafted image file. Do not put exploitable details or private notes in a
public issue.

Reports are handled by an AI agent that the repository owner assigns, without a
guaranteed response time. Fixes go into the newest release; older versions do
not receive backports.

Inkline runs inside Obsidian with the permissions of any community plugin. It
reads notes and images in your vault, writes its own ink files and preferences
there, and reads the drawing data in the vault's ink files, which may have come
from someone else's vault. It changes notes only to insert or update links to
inks. When creating an ink file, it stages a short-lived copy in its own plugin
folder (normally `.obsidian/plugins/inkline/`) and removes it when the save
finishes. At startup, it removes staging files whose names begin `.making-` and
are at least five minutes old.

Inkline keeps drafts in Obsidian's local storage for the vault on this computer.
Beyond that, it reads only a picture you choose, drop, or paste into either
editor to trace, using the browser's image decoder. It makes no network requests
and uses no Node.js or Electron APIs. A drawing or display defect without a
security impact belongs in an ordinary issue.
