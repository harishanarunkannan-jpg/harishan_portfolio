// Exposes HnswIndex to Python as hopscotch._index.
#include <pybind11/numpy.h>
#include <pybind11/pybind11.h>
#include <pybind11/stl.h>

#include <atomic>
#include <limits>
#include <optional>
#include <thread>

#include "hnsw.hpp"

namespace py = pybind11;
using hopscotch::Hit;
using hopscotch::HnswIndex;
using Floats = py::array_t<float, py::array::c_style | py::array::forcecast>;
using Mask = py::array_t<uint8_t, py::array::c_style | py::array::forcecast>;

// Checks shapes, runs `one(query)` for each row without holding the GIL, and
// returns (ids, scores). Rows with fewer than k hits are padded with id -1.
template <class SearchOne>
static py::tuple run(const HnswIndex& index, const Floats& queries, size_t k,
                     const std::optional<Mask>& allowed, size_t threads, SearchOne one) {
    if (queries.ndim() != 2 || size_t(queries.shape(1)) != index.dim())
        throw std::invalid_argument("queries must have shape (n, " + std::to_string(index.dim()) + ")");
    if (allowed && size_t(allowed->size()) != index.size())
        throw std::invalid_argument("allowed must have one entry per indexed vector");
    const size_t n = size_t(queries.shape(0));
    py::array_t<int64_t> ids({n, k});
    py::array_t<float> scores({n, k});
    const float* q = queries.data();
    const uint8_t* mask = allowed ? allowed->data() : nullptr;
    int64_t* id_out = ids.mutable_data();
    float* score_out = scores.mutable_data();
    {
        py::gil_scoped_release release;
        std::atomic<size_t> next{0};
        auto work = [&] {
            for (size_t i; (i = next.fetch_add(1)) < n;) {
                const std::vector<Hit> hits = one(q + i * index.dim(), mask);
                for (size_t j = 0; j < k; ++j) {
                    const bool have = j < hits.size();
                    id_out[i * k + j] = have ? int64_t(hits[j].second) : -1;
                    score_out[i * k + j] =
                        have ? hits[j].first : -std::numeric_limits<float>::infinity();
                }
            }
        };
        std::vector<std::thread> pool;
        for (size_t t = 1; t < std::min(threads, n); ++t) pool.emplace_back(work);
        work();
        for (auto& t : pool) t.join();
    }
    return py::make_tuple(ids, scores);
}

PYBIND11_MODULE(_index, m) {
    m.doc() = "Approximate nearest-neighbour search (HNSW) in C++";
    m.def("simd", [] { return hopscotch::dot == hopscotch::dot_scalar ? "scalar" : "avx2"; });
    py::class_<HnswIndex>(m, "HnswIndex")
        .def(py::init<size_t, size_t, size_t, uint64_t>(), py::arg("dim"), py::arg("m") = 16,
             py::arg("ef_construction") = 200, py::arg("seed") = 42)
        .def("add",
             [](HnswIndex& self, const Floats& v) {
                 if (v.ndim() != 2 || size_t(v.shape(1)) != self.dim())
                     throw std::invalid_argument("vectors must have shape (n, " +
                                                 std::to_string(self.dim()) + ")");
                 for (py::ssize_t i = 0; i < v.shape(0); ++i) self.add(v.data(i, 0));
             },
             py::arg("vectors"))
        .def("search",
             [](const HnswIndex& self, const Floats& q, size_t k, size_t ef,
                const std::optional<Mask>& allowed, size_t threads) {
                 return run(self, q, k, allowed, threads, [&](const float* v, const uint8_t* mask) {
                     return self.search(v, k, ef, mask);
                 });
             },
             py::arg("queries"), py::arg("k") = 10, py::arg("ef") = 100,
             py::arg("allowed") = py::none(), py::arg("threads") = 1)
        .def("trace",
             [](const HnswIndex& self, const Floats& q, size_t k, size_t ef) {
                 if (q.ndim() != 1 || size_t(q.shape(0)) != self.dim())
                     throw std::invalid_argument("query must have shape (" +
                                                 std::to_string(self.dim()) + ",)");
                 hopscotch::Trace trace;
                 self.search(q.data(), k, ef, nullptr, &trace);
                 py::list hops;
                 for (const auto& h : trace.hops) hops.append(py::make_tuple(h.level, h.id, h.score));
                 return py::make_tuple(hops, trace.comparisons);
             },
             "Hops as (layer, id, score), and how many vectors were compared",
             py::arg("query"), py::arg("k") = 10, py::arg("ef") = 100)
        .def("search_exact",
             [](const HnswIndex& self, const Floats& q, size_t k,
                const std::optional<Mask>& allowed, size_t threads) {
                 return run(self, q, k, allowed, threads, [&](const float* v, const uint8_t* mask) {
                     return self.search_exact(v, k, mask);
                 });
             },
             py::arg("queries"), py::arg("k") = 10, py::arg("allowed") = py::none(),
             py::arg("threads") = 1)
        .def("vector",
             [](const HnswIndex& self, uint32_t id) {
                 if (id >= self.size()) throw py::index_error("no such vector");
                 return py::array_t<float>(py::ssize_t(self.dim()), self.vector(id));
             })
        .def("save", &HnswIndex::save)
        .def_static("load", &HnswIndex::load)
        .def("__len__", &HnswIndex::size)
        .def_property_readonly("dim", &HnswIndex::dim)
        .def_property_readonly("m", &HnswIndex::m)
        .def_property_readonly("max_level", &HnswIndex::max_level)
        .def_property_readonly("memory_bytes", &HnswIndex::memory_bytes);
}
