# Sneaker stock API (for the BlueStacks / Alias agent)

Base URL (same as the app's sync link):
https://script.google.com/macros/s/AKfycbztKqJRfby8VRVUfgR-lxDbebw81bE3sljVHDro_7uREh6zPFBBHryC2YGzoeI8HGec1w/exec

Google answers with a redirect, so always follow redirects (`curl -L`). All answers are JSON with `ok: true|false`; on false, `error` says why.

Sizes can be written any way: `42`, `42.5`, `42,5`, `EU 36 2/3`. Put `US` in the size (`US 9.5`) to match the US size instead of EU. SKU ignores case, spaces and dashes.

## Read the inventory

All unsold pairs:
```
curl -sL "BASE?action=stock"
```

Unsold pairs of one SKU and size:
```
curl -sL "BASE?action=find&sku=DD1391-100&size=42"
```
Each pair has: id, brand, model, colour, sizeEU, sizeUS, sku, status, loc (shelf/box), listedOn, list (list price), sxAsk, sxBid, fake, bgrade, boxed.

## Mark a pair as listed (after the agent lists it on Alias)

```
curl -sL -H "Content-Type: application/json" -d '{"action":"listed","sku":"DD1391-100","size":"42","platform":"Alias","price":120}' "BASE"
```
Picks one matching pair that is not yet on Alias, adds Alias to its listings, sets status Listed and the list price (price is optional). The answer has the pair and `notListedYet`: how many more pairs of that SKU and size are still not on Alias. If every pair is already listed, `ok` is false: do not create another listing.

## Other actions (same POST)

- Take a listing down: `{"action":"unlisted","sku":"...","size":"...","platform":"Alias"}`
- Sold on Alias: `{"action":"sold","sku":"...","size":"...","platform":"Alias","price":150,"payout":138,"buyer":"..."}` (payout and buyer optional)

Use `"id":"P0123"` instead of sku and size to target one exact pair.

Platform names the app knows: `StockX`, `Alias`, `Vinted`, `FB/Discord deal`.

## Suggested agent loop

1. `find` the SKU and size before listing. Skip it if no unsold pair exists, or if none is free on Alias (every pair's `listedOn` already has Alias).
2. Create the listing in Alias.
3. Call `listed` right after it succeeds.

The phone/desktop app picks the changes up the next time it is opened or synced.
