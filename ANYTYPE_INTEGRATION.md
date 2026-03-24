# Anytype Integration Notes

## Live URLs

- Editor: `http://127.0.0.1:4173/flow?id=character-design-map`
- Compact embed mode: `http://127.0.0.1:4173/flow?id=character-design-map&embed=1`
- Read-only embed mode: `http://127.0.0.1:4173/flow?id=character-design-map&embed=1&readonly=1`

## What is reliable today

1. Store the PNG export inside an Anytype object for a stable visual preview.
2. Store the JSON export as the editable source of truth.
3. Store the editor URL or embed URL in the same object.
4. Use Anytype API or MCP later to automate object creation and updates.

## What needs verification in your Anytype build

Official Anytype help pages document an `Embed` block, but the examples they publicly list are services like YouTube, Miro, and Google Maps. I did not find an official statement that guarantees arbitrary custom websites can always be embedded as full interactive iframes.

That means custom web embedding should be treated as `possible but version-dependent` until you test it in your own Anytype environment.

## Practical integration strategies

### Strategy A: PNG + JSON + URL

This is the safest route.

- PNG gives you a readable preview in Anytype.
- JSON preserves editability.
- URL opens the live editor when you need to continue working.

### Strategy B: Direct web embed

If your Anytype build accepts your hosted URL in an embed block:

- deploy the app to an HTTPS domain
- use `/flow?id=xxx&embed=1` for a cleaner frame
- use `/flow?id=xxx&embed=1&readonly=1` when you want a safer display mode

### Strategy C: API-driven synchronization

The official Anytype MCP package in this workspace supports object operations and includes multipart file upload handling. From that source, I infer the integration path can include:

- create or update an Anytype object for each flow
- upload the generated PNG as a file asset
- attach JSON or store it in a text/code property
- add the editor URL as a website or bookmark field

This still needs a real API key and object schema design before implementation.

## Suggested Anytype object schema

- `Name`: flow title
- `Flow ID`: string
- `Preview PNG`: file or image
- `Flow JSON`: file or long text
- `Editor URL`: url
- `Embed URL`: url
- `Last Synced At`: date
- `Status`: select

## Recommended next build step

Implement a small sync command or server endpoint that:

1. saves JSON
2. exports PNG
3. pushes both into Anytype through API or MCP

That would turn the current whiteboard into a real Anytype companion tool instead of a standalone editor.
