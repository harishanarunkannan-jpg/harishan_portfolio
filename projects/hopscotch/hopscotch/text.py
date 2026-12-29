"""Splits text into words, and words into spelling pieces."""

import re
import unicodedata
import zlib

_ACRONYM = re.compile(r"\b(?:[a-z]\.){2,}")
_WORD = re.compile(r"[a-z0-9]+(?:[.,][0-9]+)*")
_QUOTES = str.maketrans({"\u2018": "'", "\u2019": "'"})


def tokenize(text: str) -> list[str]:
    """"The U.S.'s café" -> ["the", "us", "cafe"]"""
    text = unicodedata.normalize("NFKD", text.lower().translate(_QUOTES))
    text = text.encode("ascii", "ignore").decode()
    text = _ACRONYM.sub(lambda m: m[0].replace(".", "") + " ", text)
    text = re.sub(r"'s\b", " ", text).replace("'", "")
    return _WORD.findall(text)


def pieces(word: str, buckets: int, limit: int = 16) -> list[int]:
    """Hashed 3- to 5-letter pieces, so "ceasefires" overlaps with "ceasefire"."""
    marked = f"<{word}>"
    grams = [marked[i : i + n] for n in (5, 4, 3) for i in range(len(marked) - n + 1)]
    return [zlib.crc32(g.encode()) % buckets for g in dict.fromkeys(grams[:limit])]


def stem(word: str) -> str:
    """Drops common endings, so keyword search matches "talks" with "talk"."""
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 4 and word.endswith("ing"):
        return word[:-3]
    if len(word) > 4 and word.endswith("ed"):
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def keywords(text: str) -> list[str]:
    return [stem(w) for w in tokenize(text)]
