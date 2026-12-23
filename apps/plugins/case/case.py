#!/usr/bin/env python3
"""Change Case: the selected text in uppercase, lowercase or Title Case.

A Rivet apps plugin (docs/extensions.md in rivetsoft/apps): JSON-RPC 2.0, one message a line,
over standard input and output. The app sends the open text and the selection, as character
offsets, because the plugin.conf asks for read; the answer's insert goes over the selection,
which write allows.
"""
import json
import re
import sys

SMALL = {"a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of", "on", "or", "the", "to", "up", "via"}


def title(text):
    words = re.split(r"(\s+)", text.lower())
    out = []
    last = len(words) - 1
    for i, w in enumerate(words):
        if w.isspace() or not w:
            out.append(w)
            continue
        keep_small = w in SMALL and 0 < i < last
        out.append(w if keep_small else w[:1].upper() + w[1:])
    return "".join(out)


CHANGE = {"upper": str.upper, "lower": str.lower, "title": title}


def answer(method, params):
    if method == "initialize":
        return {"name": "case"}
    if method == "command" and params.get("command") in CHANGE:
        ctx = params.get("context") or {}
        text = ctx.get("text")
        sel = ctx.get("selection")
        if text is None or not sel or sel[0] == sel[1]:
            return {"message": "Select some text first"}
        a, b = sorted(sel)
        return {"insert": CHANGE[params["command"]](text[a:b])}
    raise LookupError(method)


def main():
    for line in sys.stdin:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        method = msg.get("method")
        if method == "exit":
            return
        if "id" not in msg:
            continue
        try:
            reply = {"jsonrpc": "2.0", "id": msg["id"], "result": answer(method, msg.get("params") or {})}
        except LookupError:
            reply = {"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32601, "message": "Change Case can't do that"}}
        sys.stdout.write(json.dumps(reply) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
