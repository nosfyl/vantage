# Apps that work with Vantage

Any app can join in. There is no library and no dependency: without Vantage, all of this does nothing. Shortwave ([source](https://github.com/nosfyl/shortwave)) is a working example.

## In `vantage.json`

One file at the top of your desk, the same one that lists [widgets](WIDGETS.md). Every field is optional.

```json
{
  "links": true,
  "search": "/apps/myapp/api/search",
  "actions": "/apps/myapp/actions",
  "screensaver": "/apps/myapp/screensaver",
  "public": "/myapp"
}
```

**`search`** is a path on your ship. When someone types two or more letters in the launcher, Vantage requests it with `?q=` and shows up to 8 results. Return JSON, best match first:

```json
[{ "title": "Night drive", "sub": "~zod", "url": "/apps/myapp/~zod/night-drive" }]
```

`url` must be a path on the same ship. Check `authenticated.req` before answering.

**`actions`** is a script that lets people do things straight from the launcher: `timer 10m pasta`, `log curl 3x10 25`. Serve it as `text/javascript`. It's a module whose default export gets what was typed and returns what that could do, right away:

```js
export default q => {
  const m = q.match(/^task (.+)$/i);
  if (m) return [{ title: 'Add task: ' + m[1], sub: 'Inbox', run: async () => {
    const r = await fetch('/apps/myapp/api/task', { method: 'POST', body: JSON.stringify({ text: m[1] }) });
    if (!r.ok) throw Error('not saved');               // shown to the user
    const { id } = await r.json();
    return { said: 'Task added', undo: () => fetch('/apps/myapp/api/task/' + id, { method: 'DELETE' }) };
  } }];
  return 'task'.startsWith(q.toLowerCase()) ? [{ title: 'task call mum', sub: 'Add a task', fill: 'task ' }] : [];
};
```

Each answer has a `title`, an optional `sub`, and one of:

| | |
|---|---|
| `run` | Called when it's picked. Return nothing, a line to show, or `{ said, undo }` for a notice with an Undo button. |
| `url` | A path on the same ship, opened in your app's window. Good for things you can find without asking the ship: Sextant does this for ships. |
| `fill` | Not something to do yet: a hint, which puts this text in the box when picked. Offer one while the first word is still being typed. |

Up to 6 are shown per app. It's called on every keystroke, so don't fetch before answering: start loading, and answer from what you have. Say exactly what will happen in `title`, since Enter does it. The script runs in Vantage's own page, so keep it small and don't touch the page. A new version is loaded when your desk changes. [Savor](https://github.com/nosfyl/savor/blob/main/desk/web/actions.js), [Iron](https://github.com/nosfyl/iron/blob/main/desk/web/actions.js) and [Sextant](https://github.com/nosfyl/sextant/blob/main/desk/web/actions.js) have one.

**`links`** says that your addresses mean the same thing on every ship, because they name the ship that hosts the thing: `/apps/myapp/~zod/night-drive`. Then a link like that, on any ship's domain, opens in the reader's own copy of your app when they click it in Messages. Only set it if opening an address never changes anything.

**`public`** is a page anyone can open without logging in. Vantage offers it for the visitor page. Without this it tries `/<desk>`. It opens in a frame, so allow `frame-ancestors 'self'`.

**`screensaver`** is a page Vantage shows over its whole window when its user has been away. It gets no clicks or keys, and any of those ends it. Don't hold a wake lock there, so the screen can still sleep. If several apps have one, the user picks in Settings.

## Messages

Your app runs in a frame on the same origin, so it talks to Vantage with `postMessage`. Always pass `location.origin`, and check `e.source === parent` and `e.origin === location.origin` on what comes in.

Say hello once your page can answer. Nothing else works until you do:

```js
const tell = m => { if (parent !== window) parent.postMessage(m, location.origin); };
tell({ vantage: 'app', can: ['go'] });
```

Vantage replies `{ vantage: 'app', can: [...] }` with what it can do: `media`, `open`, and `share` and `message` if Tlon is installed. Only show a share button once you've heard `share`.

### Moving to another page

With `can: ['go']`, notifications, links and search results reach a window that's already open as `{ vantage: 'go', path }`. Go there without reloading. Leave `go` out and Vantage opens a window or loads the address instead.

### Wearing the user's theme

With `can: ['theme']`, Vantage sends `{ vantage: 'theme', light, vars }` straight after hello, and again whenever the theme changes. `vars` holds CSS variables to set on your `<html>`: `--acc`, `--acc-rgb` (three numbers, for `rgba()`), `--text`, `--text2`, `--dim`, `--faint`, `--ok`, `--warn`, `--bad`, `--violet`, and `--rk` (how round corners are, 0 for square). Sextant ([source](https://github.com/nosfyl/sextant)) does this.

### Opening another app

`tell({ vantage: 'open', desk: 'calendar', path: '/apps/calendar' })` opens an installed app in a window of its own.

### Messaging someone

`tell({ vantage: 'message', ship: '~sampel-palnet' })` opens a DM with them in Messages. Nothing is sent until the user writes something.

### What's playing

Send this when something starts, stops, seeks or changes:

```js
tell({ vantage: 'media', media: {
  title: 'Night drive', by: 'Artist', art: 'https://…', path: '/apps/myapp/~zod/night-drive',
  playing: true, at: 12.5, len: 180, prev: false, next: true,   // seconds
} });
```

`media: null` clears it. There's no need to send the position as it moves. The header's controls come back as `{ vantage: 'media', do }`, where `do` is `play`, `pause`, `prev`, `next`, or `seek` with `at` in seconds. When another app starts playing, yours is sent `pause`.

### Sharing

```js
tell({ vantage: 'share', title: 'Night drive', by: 'Artist', art: 'https://…', path: '/apps/myapp/~zod/night-drive', note: 'Only your pals can open this' });
```

Vantage asks who to send it to, and sends a link card through Tlon. `note` is optional and shown to the sender only. Your app never sends anything itself.
