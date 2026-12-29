"""Trains the text model to match each headline with its own article text."""

import time

import numpy as np

from .data import Article
from .model import SparseAdam, TextEncoder, contrastive_loss
from .text import tokenize

DEV_SIZE = 5000


def split_articles(articles: list[Article], seed: int = 7) -> tuple[list[Article], list[Article]]:
    """Training and development articles. Test articles are in neither."""
    pool = [a for a in articles if a.split == "train"]
    order = np.random.default_rng(seed).permutation(len(pool))
    cut = min(DEV_SIZE, len(pool) // 10)
    return [pool[i] for i in order[cut:]], [pool[i] for i in order[:cut]]


def retrieval_accuracy(model, queries, texts, k=10) -> float:
    """Share of queries whose own text (same position) is in the top k."""
    q, t = model.encode_tokens(queries), model.encode_tokens(texts)
    hits = 0
    for i in range(0, len(q), 1000):
        s = q[i : i + 1000] @ t.T
        own = s[np.arange(len(s)), np.arange(i, i + len(s))]
        hits += int(((s > own[:, None]).sum(1) < k).sum())
    return hits / len(q)


def train(articles, dim=256, epochs=4, batch_size=1024, rate=0.006, scale=20.0,
          word_dropout=0.1, seed=0, log=print) -> TextEncoder:
    train_set, dev_set = split_articles(articles)
    model = TextEncoder.from_texts((f"{a.title} {a.text}" for a in train_set), dim=dim, seed=seed)
    log(f"{len(train_set):,} training articles, {model.parameter_count:,} parameters")
    titles = [tokenize(a.title) for a in train_set]
    texts = [tokenize(a.text) for a in train_set]
    dev = [tokenize(a.title) for a in dev_set], [tokenize(a.text) for a in dev_set]

    rng = np.random.default_rng(seed)
    adam = SparseAdam(model.params)
    steps = epochs * (len(train_set) // batch_size)
    step, start = 0, time.time()

    def drop(tokens):
        kept = [t for t, r in zip(tokens, rng.random(len(tokens))) if r >= word_dropout]
        return kept or tokens

    for epoch in range(1, epochs + 1):
        order = rng.permutation(len(train_set))
        losses = []
        for i in range(0, len(order) - batch_size + 1, batch_size):
            rows = order[i : i + batch_size]
            out, cache = model.forward(model.batch([drop(titles[r]) for r in rows]
                                                   + [drop(texts[r]) for r in rows]))
            loss, grad_a, grad_b = contrastive_loss(out[:batch_size], out[batch_size:], scale)
            grads = model.backward(np.concatenate([grad_a, grad_b]), cache)
            now = rate * min(1, (step + 1) / 100) * 0.5 * (1 + np.cos(np.pi * step / steps))
            adam.step(grads, {"words": now, "pieces": now, "weights": now})
            losses.append(loss)
            step += 1
        log(f"epoch {epoch}: loss {np.mean(losses):.3f}, "
            f"dev top-10 {retrieval_accuracy(model, *dev):.1%} of {len(dev_set):,}, "
            f"{time.time() - start:.0f}s")
    return model
