"""The text model: turns a headline or an article into a vector, in NumPy.

A word's vector is its own embedding plus the average of its spelling pieces.
A text's vector is the weighted sum of its word vectors, scaled to length 1.
Everything is learned: the embeddings, the pieces and one weight per word.
"""

import json
from collections import Counter
from pathlib import Path

import numpy as np

from .text import pieces, tokenize

PIECES_PER_WORD = 16


class TextEncoder:
    def __init__(self, vocab: list[str], idf: np.ndarray, dim: int, buckets: int, seed: int = 0):
        rng = np.random.default_rng(seed)
        self.vocab = vocab
        self.dim = dim
        self.buckets = buckets
        self.word_id = {w: i for i, w in enumerate(vocab)}
        # The last row of each table belongs to unknown words and stays at zero.
        scale = 1 / np.sqrt(dim)
        self.params = {
            "words": rng.normal(0, scale, (len(vocab) + 1, dim)).astype(np.float32),
            "pieces": rng.normal(0, scale, (buckets + 1, dim)).astype(np.float32),
            "weights": np.log(np.append(idf, idf.max())).astype(np.float32),
        }
        self.params["words"][-1] = 0
        self.params["pieces"][-1] = 0
        self._cache: dict[str, tuple[int, np.ndarray]] = {}

    @classmethod
    def from_texts(cls, texts, dim=256, buckets=50_000, max_words=50_000, min_count=2, seed=0):
        counts = Counter()
        n = 0
        for text in texts:
            counts.update(set(tokenize(text)))
            n += 1
        kept = [(w, c) for w, c in counts.most_common(max_words) if c >= min_count]
        idf = np.array([np.log(1 + n / c) for _, c in kept])
        return cls([w for w, _ in kept], idf, dim, buckets, seed)

    @property
    def parameter_count(self) -> int:
        return sum(p.size for p in self.params.values())

    # ------------------------------------------------------------- encoding

    def _lookup(self, word: str) -> tuple[int, np.ndarray]:
        if (hit := self._cache.get(word)) is None:
            padded = np.full(PIECES_PER_WORD, self.buckets, np.int32)
            ids = pieces(word, self.buckets, PIECES_PER_WORD)
            padded[: len(ids)] = ids
            hit = (self.word_id.get(word, len(self.vocab)), padded)
            self._cache[word] = hit
        return hit

    def batch(self, token_lists: list[list[str]]) -> dict:
        """Collects a batch's distinct words and a text-by-word count matrix."""
        column: dict[str, int] = {}
        counts = Counter()
        for row, tokens in enumerate(token_lists):
            for t in tokens:
                counts[row, column.setdefault(t, len(column))] += 1
        looked_up = [self._lookup(w) for w in column]
        bag = np.zeros((len(token_lists), len(column)), np.float32)
        if counts:
            rows, cols = np.array(list(counts)).T
            bag[rows, cols] = np.sqrt(np.array(list(counts.values()), np.float32))
        return {
            "bag": bag,
            "words": np.array([i for i, _ in looked_up], np.int64),
            "pieces": np.array([p for _, p in looked_up], np.int64).reshape(-1, PIECES_PER_WORD),
        }

    def forward(self, batch: dict) -> tuple[np.ndarray, dict]:
        p = self.params
        present = batch["pieces"] != self.buckets
        share = 1 / np.maximum(present.sum(1), 1, dtype=np.float32)
        word_vecs = p["words"][batch["words"]] + p["pieces"][batch["pieces"]].sum(1) * share[:, None]
        weight = np.exp(p["weights"][batch["words"]])
        weighted_bag = batch["bag"] * weight
        total = weighted_bag @ word_vecs
        norm = np.linalg.norm(total, axis=1, keepdims=True) + 1e-8
        out = total / norm
        return out, {"batch": batch, "word_vecs": word_vecs, "weighted_bag": weighted_bag,
                     "norm": norm, "out": out, "share": share}

    def backward(self, grad_out: np.ndarray, cache: dict) -> dict:
        """Gradients as (row ids, values) for the rows this batch touched."""
        batch, out = cache["batch"], cache["out"]
        # Through the scaling to length 1.
        grad_total = (grad_out - (grad_out * out).sum(1, keepdims=True) * out) / cache["norm"]
        grad_vecs = cache["weighted_bag"].T @ grad_total
        # The weight is exp(w), so its gradient is the word's whole contribution.
        grad_weight = (grad_vecs * cache["word_vecs"]).sum(1)

        # Unknown words share one row: they add no word gradient of their own.
        known = batch["words"] != len(self.vocab)
        ids = batch["words"][known]
        flat = batch["pieces"].ravel()
        used = np.flatnonzero(flat != self.buckets)
        order = used[np.argsort(flat[used], kind="stable")]
        piece_ids, starts = np.unique(flat[order], return_index=True)
        per_piece = (grad_vecs * cache["share"][:, None])[order // PIECES_PER_WORD]
        return {
            "words": (ids, grad_vecs[known]),
            "weights": (ids, grad_weight[known]),
            "pieces": (piece_ids, np.add.reduceat(per_piece, starts, axis=0)),
        }

    def encode_tokens(self, token_lists: list[list[str]], batch_size: int = 512) -> np.ndarray:
        out = np.zeros((len(token_lists), self.dim), np.float32)
        for i in range(0, len(token_lists), batch_size):
            part = token_lists[i : i + batch_size]
            if any(part):
                out[i : i + len(part)] = self.forward(self.batch(part))[0]
        return out

    def encode(self, texts: list[str]) -> np.ndarray:
        return self.encode_tokens([tokenize(t) for t in texts])

    # ---------------------------------------------------------------- files

    def save(self, path: Path) -> None:
        config = json.dumps({"dim": self.dim, "buckets": self.buckets, "vocab": self.vocab})
        np.savez(path, config=np.array(config), **self.params)

    @classmethod
    def load(cls, path: Path) -> "TextEncoder":
        with np.load(path, allow_pickle=False) as f:
            config = json.loads(str(f["config"]))
            model = cls.__new__(cls)
            model.vocab, model.dim, model.buckets = config["vocab"], config["dim"], config["buckets"]
            model.word_id = {w: i for i, w in enumerate(model.vocab)}
            model.params = {k: f[k] for k in ("words", "pieces", "weights")}
            model._cache = {}
        return model


def contrastive_loss(a: np.ndarray, b: np.ndarray, scale: float) -> tuple[float, np.ndarray, np.ndarray]:
    """Row i of `a` should match row i of `b` and no other row, both ways round.

    Returns the loss and its gradients with respect to `a` and `b`.
    """
    n = len(a)
    logits = scale * (a @ b.T)
    diag = np.arange(n)
    loss = 0.0
    grad = np.zeros_like(logits)
    for axis in (1, 0):
        shifted = logits - logits.max(axis=axis, keepdims=True)
        prob = np.exp(shifted)
        prob /= prob.sum(axis=axis, keepdims=True)
        loss -= float(np.log(prob[diag, diag] + 1e-12).mean()) / 2
        prob[diag, diag] -= 1
        grad += prob / (2 * n)
    grad *= scale
    return loss, grad @ b, grad.T @ a


class SparseAdam:
    """Adam that only touches the rows used by the current batch."""

    def __init__(self, params: dict[str, np.ndarray], beta1=0.9, beta2=0.999, eps=1e-8):
        self.params, self.beta1, self.beta2, self.eps = params, beta1, beta2, eps
        self.m = {k: np.zeros_like(p) for k, p in params.items()}
        self.v = {k: np.zeros_like(p) for k, p in params.items()}
        self.steps = 0

    def step(self, grads: dict, rates: dict[str, float]) -> None:
        self.steps += 1
        fix1 = 1 - self.beta1**self.steps
        fix2 = 1 - self.beta2**self.steps
        for name, (ids, g) in grads.items():
            m = self.beta1 * self.m[name][ids] + (1 - self.beta1) * g
            v = self.beta2 * self.v[name][ids] + (1 - self.beta2) * g * g
            self.m[name][ids], self.v[name][ids] = m, v
            self.params[name][ids] -= rates[name] * (m / fix1) / (np.sqrt(v / fix2) + self.eps)
