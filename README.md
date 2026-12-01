# Tiny Robot Coffee Buddy

make.fun bounty entry for **Tiny Robot Coffee Buddy Art Jam** ($2, top 5 split the pool).

A single `main.ts` draws one square PNG picture (1024×1024, under 1 MiB)
of the cutest tiny robot buddy holding a cup of coffee — a cozy indie-game
icon: big expressive eyes, rosy cheeks, a warm smile, a teal body, and an
orange mug with a happy face, coffee, and rising steam, with a little heart
floating above the cup like latte art.

## How it works

- Pure Node.js standard library only — no network, no downloaded assets,
  no external images.
- The picture is drawn programmatically into a raw RGBA pixel buffer
  (rendered at 2× and downsampled for smooth edges) and encoded as a PNG
  with a hand-written encoder (`node:zlib` for the DEFLATE stream).
- Fully deterministic: the same run always writes byte-identical output.

## Run

```sh
node main.ts
```

The program writes its output only to `process.env.MAKEFUN_OUTPUT_DIR`
(or `/output` by default):

```
$output_dir/entry.png   # 1024x1024 PNG, ~45 KB
```

## Test

```sh
cd /tmp
MAKEFUN_OUTPUT_DIR=/tmp/robot-test-output node /path/to/main.ts
```

Exit code 0. Verified deterministic: two consecutive runs produce
identical SHA-256 hashes.

## License

See `LICENSE`.
