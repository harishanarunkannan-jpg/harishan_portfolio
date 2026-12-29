"""Text cleaning, keyword search, the engine and the web API."""

import math

import numpy as np
import pytest
from fastapi.testclient import TestClient

from hopscotch.api import create_app
from hopscotch.bm25 import BM25, top_k
from hopscotch.data import Article, clean, split_agency
from hopscotch.engine import Engine
from hopscotch.model import TextEncoder
from hopscotch.text import keywords, tokenize

ROWS = [
    ("Oil prices climb", "Crude oil prices climbed on supply fears.", 2, "Reuters"),
    ("Striker scores twice", "The striker scored two goals in the cup final.", 1, "AP"),
    ("Probe photographs moon", "The spacecraft sent pictures of a moon of Saturn.", 3, ""),
    ("Leaders meet for talks", "Two presidents met to discuss a ceasefire.", 0, "AFP"),
    ("Chip maker cuts jobs", "The chip maker will cut 500 jobs as sales fall.", 2, ""),
]


@pytest.fixture(scope="module")
def engine():
    articles = [Article(*row, "train") for row in ROWS]
    model = TextEncoder.from_texts([f"{a.title} {a.text}" for a in articles], dim=64, min_count=1)
    return Engine.build(articles, model)


@pytest.fixture(scope="module")
def client(engine):
    with TestClient(create_app(engine)) as c:
        yield c


def test_clean_repairs_broken_entities():
    assert clean("shouldn #39;t pay \\$40m &lt;b&gt;now&lt;/b&gt;\\today") == "shouldn't pay $40m now today"
    assert clean("the company #39;s plan") == "the company's plan"
    assert clean("closes in as #39;Tokage #39; nears") == "closes in as 'Tokage ' nears"


def test_agency_moves_to_its_own_field():
    assert split_agency("Oil up (Reuters)", "Reuters - Oil rose.") == ("Oil up", "Oil rose.", "Reuters")
    assert split_agency("Oil up", "LONDON (AP) -- Oil rose.") == ("Oil up", "Oil rose.", "AP")
    assert split_agency("Oil up", "The AP - a news agency.") == ("Oil up", "The AP - a news agency.", "")


def test_tokenize():
    assert tokenize("The U.S.'s café won't pay 3.5%") == ["the", "us", "cafe", "wont", "pay", "3.5"]
    assert keywords("talks parties cutting") == keywords("talk party cutt")


def test_bm25_matches_the_formula():
    docs = [["a", "b", "a"], ["b", "c"], ["c", "c", "c", "d"]]
    k1, b = 1.2, 0.75
    scores = BM25(docs, k1, b).scores(["a", "c"])
    for d, got in zip(docs, scores):
        want = 0
        for term in ("a", "c"):
            df = sum(term in x for x in docs)
            f = d.count(term)
            want += math.log(1 + (3 - df + 0.5) / (df + 0.5)) * f * (k1 + 1) / (
                f + k1 * (1 - b + b * len(d) / 3))
        assert got == pytest.approx(want, rel=1e-5)


def test_top_k_orders_and_breaks_ties():
    assert top_k(np.array([1, 3, 3, 2.0]), 3).tolist() == [1, 2, 3]
    assert top_k(np.array([1.0]), 5).tolist() == [0]


@pytest.mark.parametrize("mode", ["hybrid", "semantic", "keyword"])
def test_each_mode_finds_the_article(engine, mode):
    assert engine.search("spacecraft pictures of Saturn", mode)["results"][0]["id"] == 2


def test_category_filter(engine):
    for mode in ("hybrid", "semantic", "keyword"):
        found = engine.search("the chip maker prices", mode, "Business")["results"]
        assert found and {r["category"] for r in found} == {"Business"}


def test_matched_words_skip_common_ones(engine):
    top = engine.search("the striker scored", "keyword")["results"][0]
    assert set(top["matched"]) == {"striker", "scored"}


def test_query_without_words(engine):
    assert engine.search("?!")["results"] == []
    assert engine.trace("?!")["hops"] == []


def test_save_and_load(engine, tmp_path):
    engine.save(tmp_path)
    again = Engine.load(tmp_path)
    assert again.articles == engine.articles
    a, b = (e.search("jobs")["results"] for e in (engine, again))
    assert a == b
    with pytest.raises(FileNotFoundError):
        Engine.load(tmp_path / "missing")


def test_api_search(client):
    body = client.get("/api/search", params={"q": "oil", "mode": "keyword"}).json()
    assert body["results"][0]["title"] == "Oil prices climb"
    assert body["ms"]["total"] >= 0


@pytest.mark.parametrize("params", [{}, {"q": ""}, {"q": "x" * 301}, {"q": "a", "k": 0}, {"q": "a", "k": 51},
                                    {"q": "a", "mode": "magic"}, {"q": "a", "category": "Food"}])
def test_api_refuses_bad_input(client, params):
    assert client.get("/api/search", params=params).status_code == 422


def test_api_similar(client):
    ids = [r["id"] for r in client.get("/api/similar/0", params={"k": 3}).json()["results"]]
    assert len(ids) == 3 and 0 not in ids
    assert client.get("/api/similar/99").status_code == 404
    assert client.get("/api/similar/-1").status_code == 404


def test_api_trace_stats_and_page(client):
    trace = client.get("/api/trace", params={"q": "oil prices"}).json()
    assert trace["found"] == trace["k"] == 5
    assert trace["hops"][-1]["id"] == 0
    assert client.get("/api/stats").json()["articles"] == 5
    assert client.get("/api/health").json() == {"status": "ok"}
    assert "Hopscotch" in client.get("/").text
    assert client.get("/static/app.js").status_code == 200
