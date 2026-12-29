# Hopscotch

A news search engine that finds articles by what they are about, as well as by
the words they contain. It covers 122,220 articles. The vector index is
written from scratch in C++, and the text model is trained from scratch in NumPy,
with no machine learning library.

![Searching for a spacecraft that sends back pictures of a ringed planet](docs/screenshots/search.png)

The panel on the right shows the real path the index took to reach its answer,
and how long it would have taken to check every article instead.

## Run it

With Docker:

```console
$ docker compose up --build
```

Without Docker, with Python 3.10 or newer and a C++17 compiler:

```console
$ pip install .
$ python -m hopscotch build     # download the articles, train the model, build the index
$ python -m hopscotch serve     # http://127.0.0.1:8000
$ python -m hopscotch search "storm forces people to leave their homes"
```

The first start takes about 7 minutes on 4 CPU cores, nearly all of it training.
After that the saved model and index are reused. No GPU is needed.

The API is described at `/docs` while the server is running.

## Results

Measured by `bench/evaluate.py` and saved in [docs/results.json](docs/results.json).

**Search quality.** Each of 7,585 held-out headlines is used as a search. The
right answer is the one article it came from, out of all 122,220. Only article
texts are searched, not headlines. The model never saw these articles in training.

| Method | Right article first | Right article in top 10 |
| --- | --- | --- |
| BM25 keyword search | 26.3% | 55.0% |
| Text model alone | 22.2% | 57.7% |
| Hybrid of both | 27.4% | 60.5% |

Hybrid beats BM25 by 5.5 points in the top 10 (95% interval 4.9 to 6.2).
Alone, the model is better than BM25 in the top 10 but worse at putting the right article first.

**Index speed.** One thread, one search at a time, AVX2, on an Intel(R) Xeon(R) Processor @ 2.30GHz.
Recall is the share of the true 10 closest articles that the index finds.
Speed is compared with the faster of two exact searches: C++ (7.5 ms) and NumPy (8.0 ms).

| Search width | Recall | Time | Faster than exact |
| --- | --- | --- | --- |
| 16 | 88.6% | 0.05 ms | 157x |
| 32 | 93.4% | 0.07 ms | 105x |
| 64 | 96.1% | 0.13 ms | 59x |
| 128 (used by the app) | 97.8% | 0.24 ms | 31x |
| 256 | 98.8% | 0.48 ms | 16x |
| 512 | 99.4% | 1.14 ms | 7x |

Timings move by 10 to 20% between runs. These time the index alone. A full hybrid search,
including the model and the keyword scores, takes about 2 to 6 ms.

## How it works

**Text model** (`hopscotch/model.py`). A word's vector is its own embedding plus the
average of its 3- to 5-letter pieces, so unknown words still get a useful vector. A
text is the weighted sum of its words, scaled to length 1. In training, each batch
holds 1,024 headlines and their articles, and the model learns to match each headline
to its own article and not the other 1,023. The gradients are worked out by hand and
checked against finite differences in the tests. It has 23.4M parameters.

**Vector index** (`cpp/hnsw.hpp`). A Hierarchical Navigable Small World graph
([Malkov and Yashunin, 2016](https://arxiv.org/abs/1603.09320)). Articles are linked
to their neighbours across several layers. A search starts in the top layer, where a
few articles are far apart, then hops closer and drops down until it reaches the
bottom layer, which holds everything. It uses AVX2 where the CPU has it, supports
section filters and parallel searches, and refuses to load damaged files.

**Hybrid ranking** (`hopscotch/engine.py`). Takes the 100 best articles from the index
and the 100 best from BM25, then ranks them by a weighted mix of both scores.

| Path | Contents |
| --- | --- |
| `cpp/` | vector index and its Python binding |
| `hopscotch/data.py` | download, checksum, text repair, duplicate removal |
| `hopscotch/train.py`, `model.py` | training and the text model |
| `hopscotch/bm25.py` | keyword search |
| `hopscotch/engine.py`, `api.py`, `static/` | search engine, web API, web page |
| `tests/` | 37 tests: `pip install -e '.[test]'`, then `pytest` |

## Choices that keep the numbers honest

- News agency names appear in both the headline, "(Reuters)", and the article,
  "Reuters -". They are moved to a separate field, because otherwise a headline could
  find its article by agency name.
- Repeated articles are removed, and a repeat found in both halves of the data is kept
  only for testing.
- Settings were chosen on 5,000 separate development headlines, not on the test ones.
- BM25 gets word stemming and tuned settings, so the model is compared with a good baseline.

## Limits

- The model adds up words and ignores their order, so it cannot tell "dog bites man"
  from "man bites dog". Short, loosely worded searches can go off topic in Meaning mode.
  Hybrid is the default for this reason.
- Different write-ups of the same event are separate articles, so a headline can find
  another outlet's version first. The test counts that as a miss.
- The articles are from the mid-2000s and are not updated.
- Tested on Linux only. The code has a non-AVX2 path for other CPUs, which was not benchmarked.

## Data and credits

The articles are the AG News set, collected by Antonio Gulli and prepared by Zhang,
Zhao and LeCun ([Character-level Convolutional Networks for Text Classification](https://arxiv.org/abs/1509.01626), 2015).
Its terms allow research and other non-commercial use. The articles are downloaded
when you build, and are not stored in this repository.

The page uses the Bricolage Grotesque and Instrument Sans fonts, under the SIL Open
Font License in `hopscotch/static/fonts/`.
