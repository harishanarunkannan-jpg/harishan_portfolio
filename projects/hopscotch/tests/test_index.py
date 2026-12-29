import numpy as np
import pytest

from hopscotch._index import HnswIndex


def unit(n, dim=32, seed=0):
    v = np.random.default_rng(seed).normal(size=(n, dim)).astype(np.float32)
    return v / np.linalg.norm(v, axis=1, keepdims=True)


@pytest.fixture(scope="module")
def built():
    vectors = unit(5000)
    index = HnswIndex(32)
    index.add(vectors)
    return index, vectors


def test_exact_search_matches_numpy(built):
    index, vectors = built
    queries = unit(50, seed=1)
    ids, scores = index.search_exact(queries, 10)
    truth = queries @ vectors.T
    assert (ids == np.argsort(-truth, axis=1)[:, :10]).all()
    np.testing.assert_allclose(scores, -np.sort(-truth, axis=1)[:, :10], atol=1e-5)


def test_recall_is_high(built):
    index, _ = built
    queries = unit(200, seed=2)
    exact, _ = index.search_exact(queries, 10)
    found, _ = index.search(queries, 10, 200)
    recall = np.mean([len(set(a) & set(b)) / 10 for a, b in zip(exact, found)])
    assert recall > 0.95


def test_every_vector_finds_itself(built):
    index, vectors = built
    ids, scores = index.search(vectors, 1, 64, threads=4)
    assert (ids[:, 0] == np.arange(len(vectors))).mean() > 0.99
    assert scores.max() < 1.001


def test_threads_give_the_same_answer(built):
    index, _ = built
    queries = unit(300, seed=3)
    one, four = index.search(queries, 5, 50), index.search(queries, 5, 50, threads=4)
    assert (one[0] == four[0]).all() and (one[1] == four[1]).all()


def test_filter_only_returns_allowed(built):
    index, vectors = built
    allowed = np.arange(5000) % 10 == 0
    ids, _ = index.search(unit(50, seed=4), 10, 100, allowed)
    assert (ids % 10 == 0).all()
    ids, _ = index.search(unit(1), 3, 10, np.zeros(5000, bool))
    assert (ids == -1).all()


def test_save_and_load(built, tmp_path):
    index, _ = built
    path = str(tmp_path / "index.bin")
    index.save(path)
    again = HnswIndex.load(path)
    queries = unit(100, seed=5)
    assert (again.search(queries, 10, 64)[0] == index.search(queries, 10, 64)[0]).all()
    assert len(again) == 5000


def test_damaged_files_are_refused(built, tmp_path):
    index, _ = built
    good = tmp_path / "good.bin"
    index.save(str(good))
    data = good.read_bytes()
    bad = tmp_path / "bad.bin"
    for contents in (b"", b"not an index", data[:100], data[: len(data) // 2], data[:-4]):
        bad.write_bytes(contents)
        with pytest.raises(RuntimeError):
            HnswIndex.load(str(bad))
    # A link that points outside the index: the first one follows its count.
    links = 8 + 48 + 5000 * 4 + 5000 * 32 * 4
    bad.write_bytes(data[: links + 4] + b"\xff\xff\xff\x7f" + data[links + 8 :])
    with pytest.raises(RuntimeError):
        HnswIndex.load(str(bad))


def test_small_and_empty_indexes():
    index = HnswIndex(8)
    assert (index.search(unit(1, 8), 3)[0] == -1).all()
    index.add(unit(2, 8))
    ids, _ = index.search(unit(1, 8), 5)
    assert sorted(ids[0].tolist()) == [-1, -1, -1, 0, 1]


def test_identical_vectors_stay_reachable():
    index = HnswIndex(8, m=4)
    index.add(np.repeat(unit(1, 8), 300, axis=0))
    ids, _ = index.search(unit(1, 8), 10, 50)
    assert len(set(ids[0].tolist()) - {-1}) == 10


def test_bad_input_is_refused(built):
    index, _ = built
    with pytest.raises(ValueError):
        index.search(unit(1, 16), 5)
    with pytest.raises(ValueError):
        index.search(unit(1), 5, 10, np.ones(3, bool))
    with pytest.raises(ValueError):
        HnswIndex(4).add(np.array([[1, np.nan, 0, 0]], np.float32))


def test_trace_ends_at_the_best_hit(built):
    index, vectors = built
    hops, comparisons = index.trace(vectors[42], 1, 64)
    assert hops[-1][1] == 42
    scores = [h[2] for h in hops]
    assert scores == sorted(scores)
    assert 0 < comparisons < 5000
