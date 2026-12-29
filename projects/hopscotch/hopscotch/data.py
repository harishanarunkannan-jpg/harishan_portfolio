"""Downloads AG News and turns it into clean, de-duplicated articles."""

import csv
import hashlib
import html
import re
import urllib.request
from dataclasses import dataclass
from pathlib import Path

BASE_URL = "https://raw.githubusercontent.com/mhjabreel/CharCnn_Keras/master/data/ag_news_csv/"
SHA256 = {
    "train.csv": "76a0a2d2f92b286371fe4d4044640910a04a803fdd2538e0f3f29a5c6f6b672e",
    "test.csv": "521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699",
}
CATEGORIES = ["World", "Sports", "Business", "Sci/Tech"]


@dataclass(frozen=True)
class Article:
    title: str
    text: str
    category: int  # position in CATEGORIES
    source: str  # news agency, or "" when the article does not name one
    split: str  # "train" or "test", from the original files


def download(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for name, expected in SHA256.items():
        path = folder / name
        if path.exists() and _sha256(path) == expected:
            continue
        print(f"Downloading {name}")
        partial = path.with_suffix(".part")
        urllib.request.urlretrieve(BASE_URL + name, partial)
        if _sha256(partial) != expected:
            partial.unlink()
            raise RuntimeError(f"{name} does not match the expected checksum")
        partial.replace(path)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# The files lost the "&" from many HTML entities: "#39;" should be "&#39;".
_BROKEN_ENTITY = re.compile(r"(?<!&)(#\d{2,5};|\b(?:quot|amp|lt|gt|nbsp|hellip|[lr][sd]quo|[mn]dash);)")
_TAG = re.compile(r"<[^>]{1,300}>")
_SPACE = re.compile(r"\s+")


def clean(raw: str) -> str:
    text = raw.replace("\\$", "$").replace("\\", " ")
    text = _BROKEN_ENTITY.sub(r"&\1", text)
    text = html.unescape(html.unescape(text))
    text = _TAG.sub(" ", text)
    text = re.sub(r"\s+(['\u2019](?:s|t|re|ve|ll|d|m)\b)", r"\1", text)  # "company 's" -> "company's"
    return _SPACE.sub(" ", text).strip()


# Agency names appear in the headline, "(Reuters)", and again at the start of
# the text, "Reuters -". They are moved to their own field. Left in place, they
# would let a search match an article by its agency instead of its content.
_AGENCIES = {
    "ap": "AP", "reuters": "Reuters", "afp": "AFP", "space.com": "SPACE.com",
    "canadian press": "Canadian Press", "newsfactor": "NewsFactor", "cbs.mw": "CBS MarketWatch",
    "sports network": "Sports Network", "the sports network": "Sports Network",
    "washingtonpost.com": "Washington Post", "usatoday.com": "USA Today", "ziff davis": "Ziff Davis",
    "pc world": "PC World", "maccentral": "MacCentral", "techweb": "TechWeb",
}
_NAMES = "|".join(re.escape(a) for a in sorted(_AGENCIES, key=len, reverse=True))
_TITLE_AGENCY = re.compile(rf"\s*\(({_NAMES})\)\s*$", re.I)
_TEXT_AGENCY = re.compile(rf"^(?:(?P<place>[^()]{{0,60}}?)\s*\((?P<a>{_NAMES})\)|(?P<b>{_NAMES}))\s*-+\s*", re.I)


def split_agency(title: str, text: str) -> tuple[str, str, str]:
    source = ""
    if m := _TITLE_AGENCY.search(title):
        source, title = m[1], title[: m.start()]
    if m := _TEXT_AGENCY.match(text):
        source = m["a"] or m["b"]
        text = text[m.end():]
    return title, text, _AGENCIES.get(source.lower(), "")


def load(folder: Path) -> list[Article]:
    """All usable articles, keeping the first copy of any repeated text."""
    articles, seen = [], set()
    # Test rows come first, so a repeated article is kept for testing and
    # never reaches the training set.
    for split in ("test", "train"):
        with open(folder / f"{split}.csv", encoding="utf-8", newline="") as f:
            for label, title, text in csv.reader(f):
                title, text, source = split_agency(clean(title), clean(text))
                key = re.sub(r"\W+", " ", text.lower()).strip()
                if len(key.split()) < 5 or not title or key in seen:
                    continue
                seen.add(key)
                articles.append(Article(title, text, int(label) - 1, source, split))
    return articles
