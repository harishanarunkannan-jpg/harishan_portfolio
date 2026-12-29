import numpy as np

from hopscotch.model import SparseAdam, TextEncoder, contrastive_loss

TEXTS = ["oil prices rise again", "team wins the final", "new phone goes on sale", "leaders meet for talks",
         "prices of phone rise", "team meets for the final talks", "oil sale again", "leaders win"]


def make(dim=8):
    model = TextEncoder.from_texts(TEXTS, dim=dim, buckets=50, min_count=1)
    # Gradient checks need more precision than training does.
    model.params = {k: v.astype(np.float64) for k, v in model.params.items()}
    return model


def loss_of(model, batch):
    out, cache = model.forward(batch)
    loss, ga, gb = contrastive_loss(out[:4], out[4:], 5.0)
    return loss, np.concatenate([ga, gb]), cache


def test_gradients_match_finite_differences():
    model = make()
    batch = model.batch([t.split() for t in TEXTS])
    batch["bag"] = batch["bag"].astype(np.float64)
    _, grad_out, cache = loss_of(model, batch)
    grads = model.backward(grad_out, cache)
    rng = np.random.default_rng(0)
    for name, (ids, g) in grads.items():
        for _ in range(12):
            r = rng.integers(len(ids))
            at = (ids[r],) if g.ndim == 1 else (ids[r], rng.integers(g.shape[1]))
            got = g[r] if g.ndim == 1 else g[r, at[1]]
            table = model.params[name]
            old, eps = table[at], 1e-5
            table[at] = old + eps
            up = loss_of(model, batch)[0]
            table[at] = old - eps
            down = loss_of(model, batch)[0]
            table[at] = old
            np.testing.assert_allclose(got, (up - down) / (2 * eps), rtol=1e-3, atol=1e-7)


def test_training_steps_reduce_the_loss():
    model = make(16)
    adam = SparseAdam(model.params)
    batch = model.batch([t.split() for t in TEXTS])
    first = None
    for _ in range(60):
        loss, grad, cache = loss_of(model, batch)
        first = first or loss
        adam.step(model.backward(grad, cache), dict.fromkeys(model.params, 0.02))
    assert loss < first / 3


def test_vectors_have_length_one_and_unknown_words_work():
    model = make()
    v = model.encode(["oil prices", "pricing zebra", ""])
    np.testing.assert_allclose(np.linalg.norm(v[:2], axis=1), 1, atol=1e-5)
    assert (v[2] == 0).all()


def test_save_and_load(tmp_path):
    model = make()
    model.save(tmp_path / "m.npz")
    again = TextEncoder.load(tmp_path / "m.npz")
    np.testing.assert_array_equal(model.encode(TEXTS), again.encode(TEXTS))
