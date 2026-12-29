"""The search engine: keyword, semantic and hybrid search over the articles."""

import json
import os
import time
from dataclasses import asdict
from pathlib import Path

import numpy as np

from ._index import HnswIndex
from .bm25 import BM25, top_k
from .data import CATEGORIES, Article
from .model import TextEncoder
from .text import keywords, stem, tokenize

MODES = ("hybrid", "semantic", "keyword")
EF = 128  # how widely the index searches; higher is slower and more accurate
CANDIDATES = 100  # results taken from each side before a hybrid ranking
SEMANTIC_WEIGHT = 2.0  # chosen on the development articles
# Too common to be worth highlighting. They still count towards the scores.
COMMON = set("a an and are as at be by for from in into is it its of on or that the to with".split())
K1, B = 1.2, 0.4  # BM25 settings, chosen on the development articles


def blend(keyword: np.ndarray, semantic: np.ndarray, best_keyword: float) -> np.ndarray:
    """Hybrid score. Keyword scores have no fixed range, so they are scaled to 0-1."""
    if best_keyword > 0:
        keyword = keyword / best_keyword
    return (keyword + SEMANTIC_WEIGHT * semantic) / (1 + SEMANTIC_WEIGHT)


def article_vectors(model: TextEncoder, articles: list[Article]) -> np.ndarray:
    v = model.encode([a.title for a in articles]) + model.encode([a.text for a in articles])
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-8)


class Engine:
    def __init__(self, articles: list[Article], model: TextEncoder, index: HnswIndex):
        if len(articles) != len(index):
            raise ValueError(f"index has {len(index)} vectors for {len(articles)} articles")
        self.articles, self.model, self.index = articles, model, index
        self.bm25 = BM25([keywords(f"{a.title} {a.text}") for a in articles], K1, B)
        self.category = np.array([a.category for a in articles])
        self.search("warm up")  # the first search is slow, so do it before anyone waits

    # ----------------------------------------------------------- build, files

    @classmethod
    def build(cls, articles, model, log=lambda _: None) -> "Engine":
        vectors = article_vectors(model, articles)
        index = HnswIndex(model.dim)
        start = time.perf_counter()
        step = 20_000
        for i in range(0, len(vectors), step):
            index.add(vectors[i : i + step])
            log(f"indexed {len(index):,} of {len(vectors):,}, {time.perf_counter() - start:.0f}s")
        return cls(articles, model, index)

    def save(self, folder: Path) -> None:
        folder.mkdir(parents=True, exist_ok=True)
        partial = folder / "articles.json.part"
        partial.write_text(json.dumps([list(asdict(a).values()) for a in self.articles]), "utf-8")
        self.model.save(folder / "model.npz")
        self.index.save(str(folder / "index.bin"))
        os.replace(partial, folder / "articles.json")

    @classmethod
    def load(cls, folder: Path) -> "Engine":
        for name in ("articles.json", "model.npz", "index.bin"):
            if not (folder / name).exists():
                raise FileNotFoundError(f"{folder / name} is missing. Run: python -m hopscotch build")
        rows = json.loads((folder / "articles.json").read_text("utf-8"))
        return cls([Article(*row) for row in rows], TextEncoder.load(folder / "model.npz"),
                   HnswIndex.load(str(folder / "index.bin")))

    # ---------------------------------------------------------------- search

    def search(self, query: str, mode: str = "hybrid", category: str | None = None,
               k: int = 10) -> dict:
        if mode not in MODES:
            raise ValueError(f"mode must be one of {', '.join(MODES)}")
        allowed = None if category is None else self.category == CATEGORIES.index(category)
        terms = keywords(query)
        if not terms:
            return {"results": [], "ms": {}}
        ms, clock = {}, time.perf_counter()

        def lap(name):
            nonlocal clock
            now = time.perf_counter()
            ms[name] = round((now - clock) * 1000, 3)
            clock = now

        near = np.empty(0, np.int64)
        if mode != "keyword":
            vector = self.model.encode([query])
            lap("encode")
            near = self._nearest(vector, max(k, CANDIDATES if mode == "hybrid" else k), allowed)
            lap("index")

        if mode == "semantic":
            ids = near[:k]
            meaning = self._similarity(vector, ids)
            score, word = meaning, np.zeros(len(ids))
        else:
            all_scores = self.bm25.scores(terms)
            if allowed is not None:
                all_scores[~allowed] = 0
            best = top_k(all_scores, max(k, CANDIDATES if mode == "hybrid" else k))
            ids = best[all_scores[best] > 0]
            lap("keyword")
            if mode == "hybrid":
                top = float(all_scores[ids[0]]) if len(ids) else 0.0
                ids = np.union1d(ids, near)
                meaning = self._similarity(vector, ids)
                score = blend(all_scores[ids], meaning, top)
                order = top_k(score, k)
                ids, score, meaning = ids[order], score[order], meaning[order]
                lap("rank")
            else:
                ids = ids[:k]
                score, meaning = all_scores[ids], None
            word = all_scores[ids]

        wanted = set(terms) - COMMON
        results = []
        for n, i in enumerate(ids):
            article = self.articles[i]
            words = dict.fromkeys(tokenize(f"{article.title} {article.text}"))
            results.append(self.describe(int(i)) | {
                "score": round(float(score[n]), 4),
                "keyword": round(float(word[n]), 2),
                "semantic": None if meaning is None else round(float(meaning[n]), 4),
                "matched": [w for w in words if stem(w) in wanted],
            })
        ms["total"] = round(sum(ms.values()), 3)
        return {"results": results, "ms": ms}

    def similar(self, article_id: int, k: int = 5) -> list[dict]:
        """Articles closest in meaning to this one."""
        if not 0 <= article_id < len(self.articles):
            raise IndexError("no such article")
        vector = self.index.vector(article_id)[None]
        ids = [i for i in self._nearest(vector, k + 1, None) if i != article_id][:k]
        scores = self._similarity(vector, np.array(ids, np.int64))
        return [self.describe(int(i)) | {"semantic": round(float(s), 4)} for i, s in zip(ids, scores)]

    def trace(self, query: str, k: int = 10) -> dict:
        """The path the index took to the answer, next to a full comparison."""
        if not keywords(query):
            return {"hops": [], "comparisons": 0, "articles": len(self.articles)}
        vector = self.model.encode([query])
        # Timed on their own: recording a trace slows the search down.
        t0 = time.perf_counter()
        fast, _ = self.index.search(vector, k, EF)
        t1 = time.perf_counter()
        exact, _ = self.index.search_exact(vector, k)
        t2 = time.perf_counter()
        hops, comparisons = self.index.trace(vector[0], k, EF)
        return {
            "hops": [self.describe(i) | {"layer": layer, "semantic": round(s, 4)} for layer, i, s in hops],
            "comparisons": comparisons,
            "articles": len(self.articles),
            "index_ms": round((t1 - t0) * 1000, 3),
            "exact_ms": round((t2 - t1) * 1000, 3),
            "found": len(set(fast[0].tolist()) & set(exact[0].tolist()) - {-1}),
            "k": min(k, len(self.articles)),
        }

    def describe(self, i: int) -> dict:
        a = self.articles[i]
        return {"id": i, "title": a.title, "text": a.text,
                "category": CATEGORIES[a.category], "source": a.source}

    def _nearest(self, vector, k, allowed) -> np.ndarray:
        ids, _ = self.index.search(vector, k, max(EF, k), allowed)
        return ids[0][ids[0] >= 0]

    def _similarity(self, vector, ids) -> np.ndarray:
        if len(ids) == 0:
            return np.empty(0, np.float32)
        return np.stack([self.index.vector(int(i)) for i in ids]) @ vector[0]
