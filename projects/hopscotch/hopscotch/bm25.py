"""BM25 keyword search: the classic baseline, and half of hybrid search."""

from collections import Counter

import numpy as np


class BM25:
    def __init__(self, token_lists: list[list[str]], k1: float = 1.2, b: float = 0.75):
        self.size = len(token_lists)
        lengths = np.array([len(t) for t in token_lists], np.float32)
        penalty = k1 * (1 - b + b * lengths / max(lengths.mean(), 1e-9))
        self.term_id: dict[str, int] = {}
        terms, docs, freqs = [], [], []
        for doc, tokens in enumerate(token_lists):
            for term, freq in Counter(tokens).items():
                terms.append(self.term_id.setdefault(term, len(self.term_id)))
                docs.append(doc)
                freqs.append(freq)
        terms, docs = np.array(terms, np.int32), np.array(docs, np.int32)
        freqs = np.array(freqs, np.float32)
        order = np.argsort(terms, kind="stable")
        df = np.bincount(terms, minlength=len(self.term_id))
        idf = np.log(1 + (self.size - df + 0.5) / (df + 0.5)).astype(np.float32)
        self.starts = np.concatenate([[0], np.cumsum(df)])
        self.docs = docs[order]
        # Each word's score in each article never changes, so work it out once.
        self.impact = (idf[terms] * freqs * (k1 + 1) / (freqs + penalty[docs]))[order]

    def scores(self, tokens: list[str]) -> np.ndarray:
        """One score per article."""
        out = np.zeros(self.size, np.float32)
        for term, count in Counter(tokens).items():
            if (i := self.term_id.get(term)) is not None:
                span = slice(self.starts[i], self.starts[i + 1])
                out[self.docs[span]] += count * self.impact[span]
        return out


def top_k(scores: np.ndarray, k: int) -> np.ndarray:
    """Positions of the k highest scores, best first, ties by position."""
    k = min(k, len(scores))
    if k == 0:
        return np.empty(0, np.int64)
    best = np.argpartition(-scores, k - 1)[:k]
    return best[np.lexsort((best, -scores[best]))]
