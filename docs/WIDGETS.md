# Widgets for Vantage

Your app can put widgets on the Vantage desktop and phone home page. There are two ways:

- **A card**: a small page of your own, found from one line in your app's main page. [Starscape](https://github.com/GlueWear/starscape) shows the same cards, so one page works in both. Start here.
- **`vantage.json`**: a file at the top of your desk. Use it if you want Vantage to draw a widget from JSON, with no page to write. Only Vantage reads it.

Apps can do more than widgets: search, media controls, sharing and links. See [APPS.md](APPS.md).

## Cards

1. Add a line to the `<head>` of your app's main page:

```html
<link rel="card" href="card.html">
```

2. Serve that page. The address can be anything on your ship. It can't be on another site.

Vantage follows Starscape's rules for cards, so [its guide](https://github.com/GlueWear/starscape/blob/main/web/guide.html) applies here too:

- **Size.** The user drags the card to size, in steps. An edge *n* steps long is *n* × 92 − 12 pixels: 80, 172, 264, 356, 448 or 540. Your page is exactly that size, so choose what to show with media queries. In Vantage a card starts at 264 × 172 and is at least 172 wide. On a phone it's as wide as the screen.
- **Background.** Paint your own.
- **Light and dark.** `prefers-color-scheme` follows the user's setting in Vantage. Safari may follow the system's instead.
- **Clicks.** Make anything that goes somewhere a real link, since Starscape doesn't pass other clicks or hovering to your page. A link opens the app it leads to. Buttons and fields work as usual. A click anywhere else opens your app.
- **Updates.** Use the ordinary JSON channel, as `@urbit/http-api` does. All cards share Vantage's connection. If that connection is lost and comes back, your page is loaded again, so keep anything that matters on the ship.

### Matching the user's theme

Give your colours Starscape's names, with your own values as the default. Vantage replaces them with the user's theme:

```css
:root { color-scheme: light dark; --ss-panel: #fff; --ss-ink: #1c2529; --ss-soft: #5f6d74; --ss-line: rgb(28 37 41 / .14); --ss-go: #1b8a4a; --ss-alert: #d9431a; }
@media (prefers-color-scheme: dark) { :root { --ss-panel: #151c20; --ss-ink: #e9eff1; --ss-soft: #94a3aa; --ss-line: rgb(233 239 241 / .15); --ss-go: #58d68d; --ss-alert: #ff8159; } }
body { margin: 0; background: var(--ss-panel); color: var(--ss-ink); font-family: var(--ss-sans, system-ui, sans-serif); }
.number { color: var(--vantage-acc, var(--ss-ink)); }
```

`--ss-hover`, `--ss-round`, `--ss-inner` and `--ss-mono` are set too. Two names are Vantage's own, so always give them a fallback: `--vantage-acc` (the accent) and `--vantage-warn`. Without these names, your card keeps its own colours.

### More than one

Starscape shows an app's first card. Vantage offers every one, up to 12, so put the most useful first and give each a `title`:

```html
<link rel="card" href="radar.html" title="Radar">
<link rel="card" href="watchlist.html" title="Watchlist">
```

### Moving from `vantage.json`

If a card has the same address as a widget in `vantage.json`, or its title matches the widget's `id`, Vantage shows the card in its place, including on desktops that already have the widget. It starts at the size nearest the old one's `width` and `height`. Keep the old entry for people on an older Vantage.

# Widgets from `vantage.json`

## Quick start

1. Create `vantage.json` at the top of your desk, next to `desk.docket-0`:

```json
{
  "widgets": [
    { "id": "status", "title": "My app", "data": "/apps/myapp/api/status" }
  ]
}
```

2. Make that URL return JSON:

```json
{ "value": "42", "label": "open tasks" }
```

3. `|commit` your desk. The user adds the widget from **Add widget** (right-click or long-press the desktop, or the control centre). Widgets are never added automatically.

Your desk needs `mar/json.hoon`, or the commit fails. Most desks have it; if not, copy it from `%base` or from this repo.

## The file

`vantage.json` has a `widgets` list with up to 12 entries:

| Field | | |
|---|---|---|
| `id` | required | Letters, numbers and dashes. Keep it stable: saved desktops refer to it. |
| `title` | required | Shown in the header and the Add widget menu. |
| `data` | one of these | A URL returning JSON, which Vantage draws. No front-end needed. |
| `url` | one of these | A page, shown in a frame. Draw whatever you like. |
| `width` | optional | Pixels on the desktop, 180 to 600. Default 280. Phones use the full width. |
| `height` | optional | `url` only: starting height, 40 to 1200. Default 160. |
| `refresh` | optional | `data` only: seconds between fetches, at least 10. Default 60. Nothing is fetched while Vantage is in the background. |

`data` and `url` must be paths on the same ship, starting with a single `/`. Suspended apps' widgets show as unavailable.

## Data widgets

Every field is optional. They are drawn in this order:

```json
{
  "value": "12.4",
  "label": "km this week",
  "tone": "ok",
  "text": "Two more runs to hit your goal.",
  "spark": [3, 5, 2, 8, 6, 9, 12],
  "rows": [
    { "label": "Monday", "value": "5.1 km" },
    { "label": "Overdue", "value": "2", "tone": "bad", "url": "/apps/myapp/overdue" }
  ],
  "buttons": [
    { "label": "Open", "url": "/apps/myapp" },
    { "label": "Start", "post": "/apps/myapp/api/start", "body": { "kind": "run" } }
  ]
}
```

- `value` is the big number or word; `label` sits beside it.
- `tone` colours a value: `ok`, `warn`, `bad` or `acc`.
- `spark` is a small line chart of numbers.
- `rows` shows up to 20. A row with a `url` can be tapped.
- A button has either a `url` to open, or a `post` path. `post` sends `body` as JSON and then fetches your data again.
- Everything is shown as plain text. HTML is not interpreted.

An agent scry works too, if it has a `%json` result: `"data": "/~/scry/myagent/status.json"`.

### Serving it from an agent

In a Gall agent that already handles HTTP with `/lib/server`:

```hoon
::  GET /apps/myapp/api/status
    [%apps %myapp %api %status ~]
  %-  give-simple-payload:app:server
  :-  eyre-id
  %-  json-response:gen:server
  %-  pairs:enjs:format
  :~  value+s+(scot %ud (lent tasks))
      label+s+'open tasks'
  ==
```

Check `authenticated.req` first if the data is private.

## Page widgets

Point `url` at any page your app serves. Two optional files make it match Vantage:

```html
<link rel="stylesheet" href="/apps/vantage/widget.css">
<body>
  <div class="row"><span class="big" id="n">–</span><span class="dim">open tasks</span></div>
  <button onclick="vantage.open('/apps/myapp')">Open</button>
  <script src="/apps/vantage/widget.js"></script>
  <script>
    const load = async () => { n.textContent = (await (await fetch('/apps/myapp/api/count')).json()).count; };
    vantage.on('refresh', load);
    load();
  </script>
</body>
```

**`widget.css`** gives you a transparent background, fonts, buttons, and the classes `big`, `lbl`, `dim`, `ok`, `warn`, `bad`, `acc`, `row` and `grow`. It sets the variables `--acc`, `--acc-rgb`, `--text`, `--text2`, `--dim`, `--faint`, `--ok`, `--warn`, `--bad`, `--line` and `--line2`. Use these rather than fixed colours, so your widget works in light mode too.

**`widget.js`** keeps those colours matched to the user's accent, sizes the widget to fit your page, and adds:

| | |
|---|---|
| `vantage.open(path)` | Open your app at `path` in a Vantage window. |
| `vantage.on('refresh', fn)` | The user pulled to refresh. |
| `vantage.on('theme', fn)` | The accent or the light/dark mode changed. The CSS variables are already updated; use this to redraw a canvas. `fn` gets `{ light }`, and `<html>` has the class `light` in light mode. |
| `vantage.inside` | `false` when the page is opened outside Vantage. |

Tips:

- Let the page's height follow its content. Avoid `height: 100%` or `100vh`, which stop it from being sized to fit.
- The page can be anywhere from about 180px to a full phone wide.
- The page stays loaded while other windows cover it, so keep timers slow.
- The widget is on your ship's own origin, so your app's API works with no extra login.

A complete example is the Calendar widget that ships with Vantage: [`desk/vantage.json`](../desk/vantage.json) and [`desk/web/widgets/calendar.html`](../desk/web/widgets/calendar.html).

## Checking your work

- Open `/apps/vantage/api/widgets` on your ship. Your desk should be listed with the contents of your file. If it's missing, the desk isn't running, the file isn't at the top of the desk, or its JSON doesn't parse.
- Explorer → your desk → Overview lists the widgets Vantage accepted, with a button to add each one.
- An entry with a bad `id`, no `title`, or a URL that isn't a local path is skipped, with a warning in the browser console.
- Vantage notices changes within about three minutes of a commit, or right away if you pull to refresh or reload.
