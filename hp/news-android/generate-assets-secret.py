#!/usr/bin/env python3
"""Generate AssetsSecret.java with the read-only token XOR-obfuscated.

The token is read from $ASSETS_TOKEN_FILE (default
~/.assets-read-token) at build/publish time only. It must be the
read-only ASSETS_READ_TOKEN, never the job-only write token
(~/.assets-token): the APK is publicly distributed, so an
extracted token must not be able to overwrite cloud snapshots.
The generated file must never be committed; publish-update.sh
writes it into its temp work dir and run-layout-test.sh writes
an empty stub (--allow-empty).
"""
import os
import pathlib
import sys

KEY = b"yomimono-assets-v1"

TEMPLATE = """package com.tarematsu.news;

// Generated at build time; do not commit.
final class AssetsSecret {
    private static final int[] DATA = {%s};
    private static final String KEY = "yomimono-assets-v1";

    private AssetsSecret() {
    }

    static String token() {
        byte[] key = KEY.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        byte[] raw = new byte[DATA.length];
        for (int i = 0; i < DATA.length; i++) {
            raw[i] = (byte) (DATA[i] ^ key[i %% key.length]);
        }
        return new String(raw, java.nio.charset.StandardCharsets.UTF_8);
    }
}
"""


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--allow-empty"]
    allow_empty = "--allow-empty" in sys.argv
    if len(args) != 1:
        print("usage: generate-assets-secret.py <output.java> "
              "[--allow-empty]", file=sys.stderr)
        return 2
    token_file = pathlib.Path(os.environ.get(
        "ASSETS_TOKEN_FILE", str(pathlib.Path.home() / ".assets-read-token")))
    token = token_file.read_text().strip() if token_file.exists() else ""
    if not token and not allow_empty:
        print(f"assets token not found: {token_file}", file=sys.stderr)
        return 1
    raw = token.encode()
    encoded = ",".join(str(b ^ KEY[i % len(KEY)]) for i, b in enumerate(raw))
    out = pathlib.Path(args[0])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(TEMPLATE % encoded)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
