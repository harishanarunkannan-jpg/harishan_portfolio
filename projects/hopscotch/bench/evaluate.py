"""Measures search quality and index speed. Writes docs/results.json.

Quality: each held-out headline is a search, and the right answer is the one
article it came from. Only article texts are searched, never the headlines.
Index: the same headlines against the same vectors, compared with checking
every vector. Timings use one thread and one search at a time.

    python bench/evaluate.py --data data
"""

import argparse
import json
import os
import platform
import time
from pathlib import Path

for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[name] = "1"  # must be set before NumPy loads

import numpy as np

from hopscotch import _index, data
from hopscotch.bm25 import BM25
from hopscotch.engine import B, K1, blend
from hopscotch.model import TextEncoder
from hopscotch.text import keywords
from hopscotch.train import split_articles


def quality(articles, queries, positions, vectors, model, bm25, ks=(1, 10)):
    """Share of headlines whose own article is in the top k, for each method."""
    encoded = model.encode([a.title for a in queries])
    ranks = {"bm25": [], "model": [], "hybrid": []}
    for article, vector, own in zip(queries, encoded, positions):
        word = bm25.scores(keywords(article.title))
        meaning = vectors @ vector
        for name, s in (("bm25", word), ("model", meaning), ("hybrid", blend(word, meaning, word.max()))):
            # Ties count against the method, so equal scores cannot flatter it.
            ranks[name].append(int((s >= s[own]).sum()) - 1)
    out = {name: {f"top_{k}": round(float(np.mean(np.array(r) < k)), 4) for k in ks} for name, r in ranks.items()}
    # 95% interval for the hybrid - BM25 and model - BM25 differences in top-10.
    rng = np.random.default_rng(0)
    hit = {name: np.array(r) < 10 for name, r in ranks.items()}
    for name in ("model", "hybrid"):
        diff = hit[name].astype(float) - hit["bm25"]
        means = [rng.choice(diff, len(diff)).mean() for _ in range(2000)]
        out[name]["top_10_gain_95"] = [round(float(x), 4) for x in np.percentile(means, [2.5, 97.5])]
    return out


def timed(search, queries, repeats=3):
    """Milliseconds for a typical search: each one's best of three, then the median."""
    for q in queries[:50]:
        search(q[None])
    best = np.full(len(queries), np.inf)
    for _ in range(repeats):
        for i, q in enumerate(queries):
            t = time.perf_counter()
            search(q[None])
            best[i] = min(best[i], time.perf_counter() - t)
    return round(float(np.median(best)) * 1000, 4)


def index_speed(vectors, queries):
    index = _index.HnswIndex(vectors.shape[1])
    start = time.perf_counter()
    index.add(vectors)
    build = time.perf_counter() - start
    exact, _ = index.search_exact(queries, 10, threads=os.cpu_count())
    some = queries[:300]
    exact_ms = timed(lambda q: index.search_exact(q, 10), some[:100])

    def numpy_search(q):
        s = vectors @ q[0]
        best = np.argpartition(-s, 10)[:10]
        return best[np.argsort(-s[best])]

    numpy_ms = timed(numpy_search, some[:100])
    fastest_exact = min(exact_ms, numpy_ms)
    rows = []
    for ef in (16, 32, 64, 128, 256, 512):
        found, _ = index.search(queries, 10, ef, threads=os.cpu_count())
        recall = np.mean([len(set(a) & set(b)) / 10 for a, b in zip(exact, found)])
        ms = timed(lambda q: index.search(q, 10, ef), some)
        rows.append({"ef": ef, "recall_at_10": round(float(recall), 4), "ms": ms,
                     "times_faster": round(fastest_exact / ms, 1)})
        print(rows[-1])
    return {"build_seconds": round(build, 1), "exact_cpp_ms": exact_ms, "exact_numpy_ms": numpy_ms,
            "memory_mb": round(index.memory_bytes / 1e6), "simd": _index.simd(), "settings": rows}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--dev", action="store_true", help="use the development headlines, for choosing settings")
    parser.add_argument("--out", type=Path, default=Path("docs/results.json"))
    args = parser.parse_args()

    articles = data.load(args.data / "raw")
    model = TextEncoder.load(args.data / "model.npz")
    vectors = model.encode([a.text for a in articles])
    bm25 = BM25([keywords(a.text) for a in articles], K1, B)
    place = {id(a): i for i, a in enumerate(articles)}
    queries = split_articles(articles)[1] if args.dev else [a for a in articles if a.split == "test"]
    results = {
        "articles": len(articles),
        "headlines": len(queries),
        "split": "dev" if args.dev else "test",
        "parameters": model.parameter_count,
        "quality": quality(articles, queries, [place[id(a)] for a in queries], vectors, model, bm25),
    }
    print(json.dumps(results, indent=2))
    if args.dev:
        return
    results["index"] = index_speed(vectors, model.encode([a.title for a in queries]))
    results["machine"] = {"cpu": _cpu(), "python": platform.python_version(), "numpy": np.__version__}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(results, indent=2) + "\n")
    print(json.dumps(results["index"], indent=2))


def _cpu():
    try:
        line = next(x for x in open("/proc/cpuinfo") if x.startswith("model name"))
        return line.split(":")[1].strip()
    except (OSError, StopIteration):
        return platform.processor()


if __name__ == "__main__":
    main()
