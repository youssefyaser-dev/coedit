# CoEdit

Collaborative text editing that does not need a server to decide who wins. Each copy of the text applies edits in its own order and they still end up the same.

![Three editors](docs/screenshots/editors.png)

## How it works
The text is a sequence CRDT (an RGA).
- Every character gets a unique id made of a counter and the editor name.
- An insert records which character it was typed after.
- Two inserts after the same character are ordered by id, higher first, and a skipped sibling takes its whole subtree with it. This is what makes concurrent typing in the same spot land in the same order everywhere.
- Deleting only marks the character as gone, so an insert that arrives later and points at it still finds its place.
- An operation that arrives before the one it depends on waits in a queue. Duplicates are ignored.

`applyText(replica, newText)` turns a plain text change into insert and delete operations by keeping the common start and end, so it can sit behind an ordinary textarea.

## Tests
Besides the unit cases (same-spot inserts, insert next to a deleted character, out-of-order and duplicate delivery), one test runs 25 random sessions on three replicas with edits delivered in shuffled order and checks all copies match.

## The page
`src/network.js` is a small room where edits wait in a queue while someone is offline. Switch a person off, type in two boxes, switch them back on.

## Run
```
npm test
npm start   # http://localhost:8794
```
