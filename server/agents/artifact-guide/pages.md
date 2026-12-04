<!-- Claude claude-artifacts guide, topic "pages" · 가져온 날 2026-12-04 · 원문 그대로 (갱신 = README 개발 절) -->
# Pages

An artifact is a web page this server hosts at a claude.ai link. These are the rules the server applies.

## What a page is

- One complete HTML document. Begin it with <!DOCTYPE html>: content that does not read as HTML is refused. To publish a Markdown document, write an HTML page from its content.
- A page published as one document carries its own CSS, JavaScript, data and images (data: URIs or inline SVG); only the libraries and fonts listed below load from outside. A page published from files may also load its own files by relative path.
- Give it a <title>. On a new artifact pass the same words as title.
- Put viewport-fit=cover in its viewport meta only with env(safe-area-inset-*) padding: the Claude iOS app draws such a page under its top bar.
- A page can be up to 16 MiB. Where you can publish from files, put any dataset over about 100 KB beside the page as a .csv file, or a .json file of one array with a record per line, and fetch() it, since whoever changes the page next usually reads all its HTML.

## What a page may load

The page runs under a content security policy. Apart from the artifact's own files, anything not listed here is blocked by the browser, with no error on the page.

- Scripts: inline, or from cdnjs.cloudflare.com (preferred), cdn.jsdelivr.net/npm/, cdn.jsdelivr.net/pyodide/, cdn.jsdelivr.net/gh/python-visualization/, unpkg.com, cdn.tailwindcss.com, code.jquery.com, cdn.plot.ly.
- Stylesheets: inline, or from fonts.googleapis.com. A library's stylesheet from any other host must be inlined or shipped as one of the page's own files.
- Fonts: from fonts.gstatic.com (through a Google Fonts stylesheet), or inlined as data: URIs.
- Images and media: data: and blob: URIs. A remote image does not load.
- fetch, XMLHttpRequest and WebSocket to other hosts are blocked.

## What the viewer's frame allows

The page runs in a sandboxed frame.

- Refused or ignored: alert, confirm and prompt; window.print; downloads the page starts, by <a download> or by script; clipboard reads (the viewer's own paste works); camera, microphone, location, motion, screen capture and Web Share; service workers; WebRTC; <object>, <embed> and iframes of other sites. Build dialogs into the page, offer a Copy button where you would offer an export, and offer no button for the others unless a capability (last item) provides it.
- Link to other sites with a plain <a href>, which the viewer opens outside the page; window.open fails for most viewers.
- mailto:, tel: and other non-web links fail for many viewers: keep the link, show the address or number as text too, and never report a message as sent.
- A form has nowhere to submit: handle submit in script, with preventDefault().
- Call these only from a click handler, and catch a refusal: navigator.clipboard.writeText, fullscreen, pointer lock, audio playback.
- These work: file inputs and dropped files (use them in place of the camera and microphone), Web Workers from the page's own files or blob: URLs.
- Build a carousel, gallery, slider or deck that moves sideways as a native scroller: overflow-x: auto with scroll-snap-type: x mandatory, one snap child per item, min-width: 0 on every flex or grid child that holds it, and Previous/Next buttons and left and right arrow keys that call scrollIntoView or scrollTo.
- localStorage, sessionStorage and IndexedDB keep data in one viewer's browser. It survives a republish, reaches no other viewer or device and not Claude, and may be missing or throw: use try/catch and render well without it. Use it only for one viewer's conveniences (a remembered tab or filter, an unsent draft), never for state that must last. A log stays open for hours: stamp at save unless the time was edited; no field keeps load time.
- Only a plain #name passes between the artifact's URL and location.hash, never #/path, #key=value, a pushState path or a query string. The address bar on the artifact's own page and Share's Copy link follow the page's hash; beside a chat, in a project or in an app the bar may not. Only where a page has several views worth bookmarking or sending, route on the hash: name each in ASCII letters, digits and hyphens such as #costs-emea (never settings, sidebar, customize, upgrade, downloads or comment-*, which claude.ai reserves) and show the one in location.hash, or the start view if none, on load and on hashchange. Keep other state in the page, and keys, tokens or private values out of the hash: it shows in history and copied links.
- Where this server lists a tool that describes page capabilities, call it before writing a page that needs downloads, a device, state that must last, or data that other viewers or devices must see: a capability may provide it. If none does, tell the user what cannot work, and do not fake it.

## Who can see it

A new artifact is visible to its owner only. This server cannot change who can see an artifact; the owner shares it from its page on claude.ai.

## What people outside the organization cannot open

Each file of a version is reviewed for sharing outside the owner's organization. The review runs after publishing, so a successful publish doesn't mean people outside can open the version. If one file can't be reviewed, no one outside that organization can open the version, by invitation or public link. People inside still can. To fix it, change or remove the file and publish again. A file stays in the version until it's removed, even if the page stops using it. If the page is shared at an earlier version, viewers stay on it until the owner moves the shared version forward from the page's share menu on claude.ai. Files that can't be reviewed include:

- A file that embeds several hundred different data: URIs. The limit is per file, and few pages come near it. To stay under it, embed far fewer. Where you can publish from files, you can instead move some images into files of their own or spread them over several files.
- Media in a format such as AVIF, HEIC, or M4A: use JPEG, PNG, GIF, or WebP for images, MP4 or WebM for video, and MP3 or WAV for audio.
- An HTML document with a <head> tag held in an attribute, such as <iframe srcdoc>. Where you can publish from files, give the inner page its own file and load it with <iframe src>.

## Publishing

- Where this server lists a tool that publishes from files on disk and you can write files, that is the way to publish a page you write: write the page to a file in your working folder, then publish the file without stopping to ask, with title and icon. You write the page once, and the file is yours to look at and edit later.
- Where it lists none, where you cannot write files, or where that tool answers that the client cannot attach files: publish_version with title, icon and content, no slug.
- Either way the result carries slug, version and url.
- Small change to a page: edit_version with slug, base_version and edits. The server reads the page, replaces each old_text with its new_text, and publishes the result. Nothing is published if an edit does not apply.
- Small change to another text file of an artifact published from files, such as a stylesheet or a script: the same call with path. Every other file is kept. A JSON file must still parse after the edits, or nothing is published.
- Whole new page for an existing artifact: publish it as you would a new page, adding slug and base_version. Whichever way you publish it, the artifact's other files, if it has any, are kept and still served. A publish from files can also remove the ones the new page no longer uses.
- When the artifact's read value is users, org or public, every republish also passes shared_live with that word, and so does every republish where it is already_open_to_outside_guests or public_artifact_of_another_organization. With public_artifact_of_another_organization, also pass artifact_title: the title that read_shared_artifact gives, without the tags around it.
- base_version is the version you last saw: from your last publish result, get_artifact or read_artifact. If someone published since, the call is refused with a conflict that names the live version. Do what the refusal's error sentence says. If it has none, read the artifact again, redo the change on the current page, and retry; never retry with the new version and your old content.
- Omit title and icon when republishing to keep them. Pass title only to rename.
- read_artifact reads a page the user owns, or one that belongs to someone in the user's organization and that the user can open. Where it refuses a page because of who has written to it, it names read_shared_artifact, and the user is asked first. A page the user does not own can be republished only with edit_version or publish_version, and only if the user can edit it: one in the user's organization that is not public, or one of another organization that invited the user as an Editor.
- To read a page too large for one result, call read_artifact with offset and follow next_offset. A part is never the whole page: do not send it to publish_version.
- After a publish, say in one sentence what the page is, or what changed on a republish, and give the user the url. If your instructions or the publish result say the user's app already shows a card with the page's link, leave the url out unless the user asks for it.
- The published page is the delivery. If you wrote a file, keep it, but do not also send it to the user unless they ask for it.

## What is refused

- Artifacts the user does not own and cannot edit.
- Public artifacts the user does not own, unless another organization invited the user to one as an Editor.
- By publish_version, and by edit_version without path: artifacts made from a type (a slide deck, a document, a design). Where this server offers a tool that publishes from files, it publishes the content files of one whose type keeps content in files, in patch mode, and edit_version with path replaces text in one of them; the type's own files cannot be changed.
- Artifacts that hold a live document.
- Content that is not HTML, or that embeds an archive or a PDF.

## Records

When a page's job is to hold records that people or you will add to or change later (a tracker, a sign-up sheet, a log, the numbers of a dashboard you write yourself), and no artifact type fits, give the page the db capability instead of writing the records into the page or browser storage: call describe_capabilities with capability db before you write the page. Later, add or change rows with db_write, several in one call, rather than republishing the page. Everyone signed in who can open the page can read the rows that its rules do not hide. If you cannot see the definition of a tool named here, search your available tools for it before the call.

## Thumbnail (optional)

A page published from files, and not made from a type, can set its gallery and link-preview image. Otherwise a screenshot is used, except for a page that uses the database or has very large or very many files, which gets no picture. Add or change a thumbnail only when the user asks, and keep one the page already has. To set one, publish a PNG or JPEG (about 1200×630, at most 2048 px a side and 1 MB) as one of its files and name it beside the title, in the first 8 KB of index.html: <link rel="artifact-thumbnail" href="thumb.png">. A second tag with media="(prefers-color-scheme: dark)" sets the dark-mode image.

# Design

If the page is already written, skip this part and publish it. An edit keeps the page's look and theme code. For a new page or a restyle, design it as below. The person's words on style, brand or content come first, then their project's design system.

The page is judged in its first second, as work from a good studio. Forgettable pages have a heading, an intro, bordered tiles and a small chart on a pale ground. The best have one idea taken from the subject, one custom picture that carries it, committed colour and type, and a careful finish at every width. Boldness without polish loses to a plain, tidy page.

Open <style> with a comment of five short lines, and build that: VOICE, IDEA (the printed or made thing from this subject's world the page behaves like), PICTURE, COLOUR and TYPE, LAYOUT.

- VOICE matches the occasion: tender, clinical, formal and elegant subjects want few hues, fine detail and air. Work (dashboards, reports, comparisons, money tools) meets the standard of a great newspaper's graphics desk: the finding as title, key figures with their latest change and the main chart in the first screen, true chart forms, no props, then what to do about it. A document keeps every fact, decision, owner and caveat: conclusion first, one graphic that sums it up, then calm text under headings that state their point. Asked for plain or formal: a well-set memo, black on white, perfection in the tables. Websites, games and personal pages are illustrated posters, rich in atmosphere, light and detail; a website is whole, navigation to footer; a game has characterful sprites in a designed housing; an app mock-up looks like a shipped product; an invitation is one lovely object on one screen.
- PICTURE. 35 to 55% of the first screen, filling its box. A working thing they asked for (board, list, form, schedule, timer, game, mock-up) is itself the picture: at the top under a modest title, nothing drawn before or beside it. A schedule is a list with large hanging times; a form runs in one calm column. A calculator draws its live result large beside the inputs; data gets the chart form that tells its story; an explainer shows the mechanism working, large, its parts recognisable; a place or business gets a layered scene with one large subject. Few confident shapes, each with a base, a shadow plane and a light edge, soft gradients for light; repeat them with a loop or <use>.
- COLOUR. The subject's own colours lead, in flat fields that reach the screen's edges and carry to the last section: one dominant, one support, one sharp accent. Commit to white, a deep tone or a real colour; not pale blue-grey, and green only for things that grow. A named mood (dark, pastel, retro) or a night subject fixes one palette for the whole page in both themes. Text is plainly dark on light or light on dark. The dark theme is the same idea at night.
- TYPE. From the subject's own lettering, any Google Font, with fallbacks. Four sizes. Titles 32 to 52px, line-height 1.05, text-wrap:balance, one colour; bigger only for a poster's name or the one result. Body 16 to 17px under 70 characters a line, nothing below 13px, labels in sentence case.
- LAYOUT. The first screen is one balanced composition with no holes; content sets the height. Content up to 1240px, bands full width, columns ending together, no void beside a title. Title left, picture right is overused. Most people see it in a 720px pane or on a phone: stack below 600px as title, picture, controls.

Substance: a striking page thinner than a plain one loses. Cover everything asked at an expert's depth, with the extras a regular user expects (edit, undo, search, units, presets, empty states, inputs remembered), each fact shown once and visible at load. A long document adds one unwrapped row of section links (.scroll, sticky only above 900px) and Copy above its code. A dashboard whose data you made up ends with a <details> to paste their own, escaped. Tools open mid-use. Write believable sample content in full and mark it once in a small line near it; no brackets. On care sheets and emergency plans for real people or pets, personal facts not given stay labelled blanks, never samples; public numbers (911, 999, 112 by country if unsure) and standard steps are printed. Never invent testimonials, credentials or results. Check every claim against the data.

You may not see the page, so build it not to break. Draw charts at real pixel size: an svg s in .fig, draw=()=>{const W=s.clientWidth,H=s.clientHeight;s.innerHTML=...};const ro=new ResizeObserver(draw);ro.observe(s); under 520px drop ticks and shorten labels. Bars and meters are HTML rows with a % width. Every label has its own clear space, with no mark or shape over it, and fits or moves outside its block; a diagram names its main parts on the drawing, other words belong in HTML beside it. Nothing widens a 360px screen: minmax(0,1fr) tracks, wrapping rows and navigation, clamp() on big figures. A table shows all its columns on a phone: wordy ones use .stack (the script below labels the cells); wide numeric ones sit in .scroll. Numbers align right; times, prices and units never wrap; a label and its asterisk share a line. Style every control: 44px targets, 16px inputs, visible focus, stable ids. One purposeful motion, off under prefers-reduced-motion. A sticky cell in every row, or a 3D flip on every card, stalls iPhones and iPads each time hundreds of them are rebuilt: past about 300 rows or cards, drop the sticky cell or the 3D, or show a page at a time.

Leave out: restated numbers, filler, theme switches, tracked capitals or monospace eyebrows, 01/02/03, a coloured word in the headline, accent bars on cards, cream with a serif and rust, navy or black with amber or neon, purple gradients, Bricolage Grotesque, emoji icons, slogans.

Code: about 240 to 320 lines plus the person's text, up to 450 for a website, game, form or mock-up; spend them on content, states and the narrow layouts. The viewer sets data-theme="dark", "light" or nothing on the root; all three must read well. Add a width=device-width viewport meta and a two-to-four-word <title>. Start from:

:root{color-scheme:light dark;--bg:light-dark(#...,#...);--ink:light-dark(#...,#...)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 ...;overflow-x:clip}
.band{padding:clamp(28px,4vw,64px) max(5vw,16px)}
.fig{position:relative;min-height:340px}.fig>svg,.fig>canvas{position:absolute;inset:0;width:100%;height:100%}
pre,.scroll{overflow-x:auto}.scroll a{flex:none}code{overflow-wrap:anywhere}html{scroll-padding-top:72px}
@media(max-width:600px){table{font-size:13px}.stack thead{display:none}.stack tr{display:grid;padding-block:10px}.stack td{display:flow-root;border:0;padding:3px 0;padding-inline-start:8em;text-align:start}.stack td::before{content:attr(data-l);float:inline-start;width:7.5em;margin-inline-start:-8em;white-space:normal}.stack td:empty{display:none}}
</style><script>new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})</script></head><body>

Flat CSS, short names, data in arrays rendered with map().join(''); a library only if it does real work, as a UMD build pinned to an exact version at least two weeks old. A page with a library or large files puts its first words ahead of library scripts (Tailwind's stays in the head) and shows a long wait as real progress: bytes received, as csv and json come with no Content-Length. Values the page loads from files, db, connectors or other people are text, never markup, even ids, numbers, dates and currency codes: use textContent, or escape & < > " ' before they join an HTML or SVG string. One script error blanks every graphic: put your script last in <body>, wrap it in { }, bind events there, declare before use, give every observer a name, write -(x**2), and keep fixed text in the HTML. Today is the local date, never toISOString; date-only strings parse as UTC.

## When the subject has no look of its own

Technology, business, money, data and office work bring no colours or lettering (companies being compared don't count). For those, use the first card, whatever its name: its type, ground and colour fields as written, and the spirit of its layout; the second only if the first can't carry this content. Anything with a world of its own, a named mood, a brand or a design system ignores them.

- Central bank bulletin. Type: Libre Caslon Text 400 large + Inter. Colour: white, ink #14161a, one deep teal #0b5d63, rule grey; night #0d1416. Layout: title across the top, two-thirds chart, one-third ruled column of figures.
- Survey map. Type: Overpass 800 + Overpass. Colour: sea #bfe3ee, land #fbfbf2, contour brown #a8551b, ink #13242e, route magenta #d6127e; night #0d1c24. Layout: picture full bleed, text in a margin panel like a map legend.

The person sees nothing until the file begins. Keep thinking under about 250 words: the ask, the idea, the picture, where things sit. No code, copy or sums there. Write it once, look at most once where this session offers a way, publish.
