# Flow Whiteboard

Role-design whiteboard built with React and React Flow.

## Run locally

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 4174
```

Open:

```text
http://127.0.0.1:4174/flow?id=character-design-map
```

## Routes

- `/flow?id=xxx` editable board
- `/flow?id=xxx&embed=1` compact embed view
- `/flow?id=xxx&embed=1&readonly=1` read-only embed view

## Save behavior

- Board edits auto-save to browser localStorage
- Clicking Save persists JSON immediately
- Save also exports PNG

## Anytype bridge

This project now includes a local Anytype bridge for direct object sync.

Start Anytype Desktop first, then run:

```bash
npm run anytype:bridge
```

The bridge listens at:

```text
http://127.0.0.1:3210
```

Inside the whiteboard dock:

1. Click `Connect Anytype`
2. Enter the 4-digit code shown in Anytype Desktop
3. Choose a space
4. Enable auto-sync on save

On sync, the bridge creates or updates a page object in Anytype and writes:

- preview image from the local bridge
- board title
- editable web URL
- embed URL
- latest JSON snapshot in markdown body

That means you can open the Anytype object later and click the stored whiteboard link to continue editing.

## Share a local package

The local share package is in:

```text
release/flow-whiteboard-local.zip
```

## Notes

- Anytype sync uses the official local desktop API flow with challenge-based auth
- The current sync version stores preview image + URL + JSON in the object body for reliability
- PNG is still exported locally by the whiteboard save flow
