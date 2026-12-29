// Hierarchical Navigable Small World index (Malkov & Yashunin, 2016), written
// from scratch. Vectors are compared by inner product, so callers should
// normalise them first if they want cosine similarity.
#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <memory>
#include <mutex>
#include <queue>
#include <random>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#if (defined(__GNUC__) || defined(__clang__)) && defined(__x86_64__)
#define HOPSCOTCH_AVX2 1
#include <immintrin.h>
#endif

namespace hopscotch {

// ---------------------------------------------------------------- distance

inline float dot_scalar(const float* a, const float* b, size_t n) {
    float s0 = 0, s1 = 0, s2 = 0, s3 = 0;
    size_t i = 0;
    for (; i + 4 <= n; i += 4) {
        s0 += a[i] * b[i];
        s1 += a[i + 1] * b[i + 1];
        s2 += a[i + 2] * b[i + 2];
        s3 += a[i + 3] * b[i + 3];
    }
    for (; i < n; ++i) s0 += a[i] * b[i];
    return s0 + s1 + s2 + s3;
}

#ifdef HOPSCOTCH_AVX2
__attribute__((target("avx2,fma"))) inline float dot_avx2(const float* a, const float* b,
                                                          size_t n) {
    __m256 s0 = _mm256_setzero_ps(), s1 = s0, s2 = s0, s3 = s0;
    size_t i = 0;
    for (; i + 32 <= n; i += 32) {
        s0 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i), _mm256_loadu_ps(b + i), s0);
        s1 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i + 8), _mm256_loadu_ps(b + i + 8), s1);
        s2 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i + 16), _mm256_loadu_ps(b + i + 16), s2);
        s3 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i + 24), _mm256_loadu_ps(b + i + 24), s3);
    }
    s0 = _mm256_add_ps(_mm256_add_ps(s0, s1), _mm256_add_ps(s2, s3));
    __m128 q = _mm_add_ps(_mm256_castps256_ps128(s0), _mm256_extractf128_ps(s0, 1));
    q = _mm_add_ps(q, _mm_movehl_ps(q, q));
    q = _mm_add_ss(q, _mm_movehdup_ps(q));
    float s = _mm_cvtss_f32(q);
    for (; i < n; ++i) s += a[i] * b[i];
    return s;
}
#endif

using DotFn = float (*)(const float*, const float*, size_t);

// Picks the fastest version this CPU supports, once, at start-up.
inline DotFn choose_dot() {
#ifdef HOPSCOTCH_AVX2
    __builtin_cpu_init();
    if (__builtin_cpu_supports("avx2") && __builtin_cpu_supports("fma")) return dot_avx2;
#endif
    return dot_scalar;
}
inline const DotFn dot = choose_dot();

inline void prefetch(const void* p) {
#ifdef HOPSCOTCH_AVX2
    _mm_prefetch(static_cast<const char*>(p), _MM_HINT_T0);
#else
    (void)p;
#endif
}

// ------------------------------------------------------------------- index

using Hit = std::pair<float, uint32_t>;  // (score, id); higher scores are closer

// What one search did, for showing to people.
struct Trace {
    struct Hop {
        int level;
        uint32_t id;
        float score;
    };
    std::vector<Hop> hops;   // each step to a closer vector, in order
    size_t comparisons = 0;  // vectors compared with the query
};

// Marks nodes as seen without clearing the whole array between searches.
class VisitedSet {
public:
    void begin(size_t n) {
        if (stamps_.size() < n) stamps_.resize(n, 0);
        if (++now_ == 0) {
            std::fill(stamps_.begin(), stamps_.end(), 0);
            now_ = 1;
        }
    }
    bool insert(uint32_t id) {
        if (stamps_[id] == now_) return false;
        stamps_[id] = now_;
        return true;
    }

private:
    std::vector<uint32_t> stamps_;
    uint32_t now_ = 0;
};

class HnswIndex {
public:
    HnswIndex(size_t dim, size_t m = 16, size_t ef_construction = 200, uint64_t seed = 42)
        : dim_(dim), m_(m), ef_build_(std::max(ef_construction, m)), rng_(seed) {
        if (dim == 0) throw std::invalid_argument("dim must be positive");
        if (m < 2) throw std::invalid_argument("m must be at least 2");
    }

    size_t size() const { return levels_.size(); }
    size_t dim() const { return dim_; }
    size_t m() const { return m_; }
    int max_level() const { return max_level_; }
    const float* vector(uint32_t id) const { return &data_[size_t(id) * dim_]; }

    size_t memory_bytes() const {
        size_t total = data_.size() * sizeof(float) + base_.size() * sizeof(uint32_t);
        for (const auto& links : upper_) total += links.size() * sizeof(uint32_t);
        return total;
    }

    // Not safe to call while other threads are searching.
    uint32_t add(const float* v) {
        for (size_t i = 0; i < dim_; ++i)
            if (!std::isfinite(v[i])) throw std::invalid_argument("vector has a non-finite value");
        const uint32_t id = uint32_t(size());
        const int level = random_level();
        data_.insert(data_.end(), v, v + dim_);
        base_.resize(base_.size() + 1 + 2 * m_, 0);
        upper_.emplace_back(size_t(level) * (1 + m_), 0u);
        levels_.push_back(level);

        if (id == 0) {
            entry_ = 0;
            max_level_ = level;
            return id;
        }

        const float* q = vector(id);
        Hit at{dot(q, vector(entry_), dim_), entry_};
        for (int l = max_level_; l > level; --l) at = greedy(q, at, l);

        for (int l = std::min(level, max_level_); l >= 0; --l) {
            auto found = search_layer(q, at, ef_build_, l, nullptr, build_visited_);
            at = found.front();
            const auto chosen = select_diverse(found, m_);
            set_links(id, l, chosen);
            for (const Hit& n : chosen) connect(n.second, id, l);
        }
        if (level > max_level_) {
            max_level_ = level;
            entry_ = id;
        }
        return id;
    }

    // Best k hits, closest first. `allowed`, if given, has one byte per vector;
    // zero bytes are walked through but never returned.
    std::vector<Hit> search(const float* q, size_t k, size_t ef,
                            const uint8_t* allowed = nullptr, Trace* trace = nullptr) const {
        if (size() == 0 || k == 0) return {};
        Hit at{dot(q, vector(entry_), dim_), entry_};
        if (trace) {
            trace->comparisons = 1;
            trace->hops.push_back({max_level_, at.second, at.first});
        }
        for (int l = max_level_; l > 0; --l) at = greedy(q, at, l, trace);
        auto visited = borrow_visited();
        auto found = search_layer(q, at, std::max(ef, k), 0, allowed, *visited, trace);
        give_back(std::move(visited));
        if (found.size() > k) found.resize(k);
        return found;
    }

    // Compares the query with every vector: the correct answer, slowly.
    std::vector<Hit> search_exact(const float* q, size_t k,
                                  const uint8_t* allowed = nullptr) const {
        std::priority_queue<Hit, std::vector<Hit>, std::greater<Hit>> best;
        if (k == 0) return {};
        for (uint32_t id = 0; id < size(); ++id) {
            if (allowed && !allowed[id]) continue;
            const Hit h{dot(q, vector(id), dim_), id};
            if (best.size() < k) {
                best.push(h);
            } else if (h > best.top()) {
                best.pop();
                best.push(h);
            }
        }
        return drain(best);
    }

    void save(const std::string& path) const {
        std::ofstream out(path, std::ios::binary);
        if (!out) throw std::runtime_error("cannot write " + path);
        out.write(kMagic, 8);
        const uint64_t head[] = {dim_, m_, ef_build_, size(), entry_, uint64_t(max_level_ + 1)};
        out.write(reinterpret_cast<const char*>(head), sizeof head);
        write_all(out, levels_);
        write_all(out, data_);
        write_all(out, base_);
        for (const auto& links : upper_) write_all(out, links);
        out.flush();
        if (!out) throw std::runtime_error("failed while writing " + path);
    }

    static std::unique_ptr<HnswIndex> load(const std::string& path) {
        std::ifstream in(path, std::ios::binary);
        if (!in) throw std::runtime_error("cannot open " + path);
        char magic[8];
        uint64_t head[6];
        in.read(magic, 8);
        in.read(reinterpret_cast<char*>(head), sizeof head);
        if (!in || std::memcmp(magic, kMagic, 8) != 0)
            throw std::runtime_error(path + " is not a Hopscotch index");
        const uint64_t dim = head[0], m = head[1], n = head[3];
        if (dim == 0 || dim > 65536 || m < 2 || m > 1024 || n > UINT32_MAX || (n && head[4] >= n))
            throw std::runtime_error(path + " has a damaged header");
        // Check the size before allocating, so a short file fails cleanly.
        const auto body = in.tellg();
        in.seekg(0, std::ios::end);
        const uint64_t left = uint64_t(in.tellg() - body);
        in.seekg(body);
        if (left < n * (sizeof(int32_t) + dim * sizeof(float) + (1 + 2 * m) * sizeof(uint32_t)))
            throw std::runtime_error(path + " is truncated");

        auto index = std::make_unique<HnswIndex>(dim, m, head[2]);
        index->entry_ = uint32_t(head[4]);
        index->max_level_ = int(head[5]) - 1;
        index->levels_.resize(n);
        index->data_.resize(n * dim);
        index->base_.resize(n * (1 + 2 * m));
        read_all(in, index->levels_);
        read_all(in, index->data_);
        read_all(in, index->base_);
        index->upper_.resize(n);
        for (size_t i = 0; i < n && in; ++i) {
            const int32_t level = index->levels_[i];
            if (level < 0 || level > index->max_level_)
                throw std::runtime_error(path + " is damaged");
            index->upper_[i].resize(size_t(level) * (1 + m));
            read_all(in, index->upper_[i]);
        }
        if (!in) throw std::runtime_error(path + " is truncated");
        index->check_links(path);
        return index;
    }

private:
    static constexpr const char* kMagic = "HOPHNSW1";
    static constexpr int kMaxLevel = 24;

    size_t dim_, m_, ef_build_;
    std::mt19937_64 rng_;
    std::vector<float> data_;                   // size() * dim_
    std::vector<int32_t> levels_;               // top layer of each node
    std::vector<uint32_t> base_;                // layer 0: [count, 2*m ids] per node
    std::vector<std::vector<uint32_t>> upper_;  // layers 1+: [count, m ids] per layer
    uint32_t entry_ = 0;
    int max_level_ = -1;
    VisitedSet build_visited_;
    mutable std::mutex pool_lock_;
    mutable std::vector<std::unique_ptr<VisitedSet>> pool_;

    uint32_t* links(uint32_t id, int level) {
        return level == 0 ? &base_[size_t(id) * (1 + 2 * m_)]
                          : &upper_[id][size_t(level - 1) * (1 + m_)];
    }
    const uint32_t* links(uint32_t id, int level) const {
        return const_cast<HnswIndex*>(this)->links(id, level);
    }
    size_t capacity(int level) const { return level == 0 ? 2 * m_ : m_; }

    int random_level() {
        std::uniform_real_distribution<double> uniform(0.0, 1.0);
        const double u = 1.0 - uniform(rng_);  // (0, 1], so the log is finite
        return std::min(kMaxLevel, int(-std::log(u) / std::log(double(m_))));
    }

    // Walks to the closest node on one layer, following improvements only.
    Hit greedy(const float* q, Hit at, int level, Trace* trace = nullptr) const {
        for (bool improved = true; improved;) {
            improved = false;
            const uint32_t* l = links(at.second, level);
            for (uint32_t i = 1, n = l[0]; i <= n; ++i) {
                const float s = dot(q, vector(l[i]), dim_);
                if (s > at.first) {
                    at = {s, l[i]};
                    improved = true;
                }
            }
            if (trace) {
                trace->comparisons += l[0];
                if (improved) trace->hops.push_back({level, at.second, at.first});
            }
        }
        return at;
    }

    // Best-first search that keeps the `ef` closest nodes seen so far.
    std::vector<Hit> search_layer(const float* q, Hit start, size_t ef, int level,
                                  const uint8_t* allowed, VisitedSet& visited,
                                  Trace* trace = nullptr) const {
        std::priority_queue<Hit> frontier;                                      // closest on top
        std::priority_queue<Hit, std::vector<Hit>, std::greater<Hit>> best;     // furthest on top
        visited.begin(size());
        visited.insert(start.second);
        frontier.push(start);
        if (!allowed || allowed[start.second]) best.push(start);
        float closest = start.first;

        while (!frontier.empty()) {
            const Hit at = frontier.top();
            if (best.size() >= ef && at.first < best.top().first) break;
            frontier.pop();
            const uint32_t* l = links(at.second, level);
            const uint32_t n = l[0];
            for (uint32_t i = 1; i <= n; ++i) prefetch(vector(l[i]));
            for (uint32_t i = 1; i <= n; ++i) {
                const uint32_t id = l[i];
                if (!visited.insert(id)) continue;
                const float s = dot(q, vector(id), dim_);
                if (trace) {
                    ++trace->comparisons;
                    if (s > closest) {
                        closest = s;
                        trace->hops.push_back({level, id, s});
                    }
                }
                if (best.size() < ef || s > best.top().first) {
                    frontier.push({s, id});
                    if (allowed && !allowed[id]) continue;
                    best.push({s, id});
                    if (best.size() > ef) best.pop();
                }
            }
        }
        return drain(best);
    }

    // Keeps a candidate only if it is closer to the node than to any neighbour
    // already kept. This leaves some long links, which stop the graph from
    // breaking into islands. `candidates` must be sorted closest first.
    std::vector<Hit> select_diverse(const std::vector<Hit>& candidates, size_t limit) const {
        std::vector<Hit> kept;
        std::vector<Hit> skipped;
        for (const Hit& c : candidates) {
            if (kept.size() >= limit) break;
            bool diverse = true;
            for (const Hit& k : kept) {
                if (dot(vector(c.second), vector(k.second), dim_) > c.first) {
                    diverse = false;
                    break;
                }
            }
            (diverse ? kept : skipped).push_back(c);
        }
        for (size_t i = 0; i < skipped.size() && kept.size() < limit; ++i) kept.push_back(skipped[i]);
        return kept;
    }

    void set_links(uint32_t id, int level, const std::vector<Hit>& to) {
        uint32_t* l = links(id, level);
        l[0] = uint32_t(to.size());
        for (size_t i = 0; i < to.size(); ++i) l[i + 1] = to[i].second;
    }

    // Adds the back-link from -> to, re-choosing links if the node is full.
    void connect(uint32_t from, uint32_t to, int level) {
        uint32_t* l = links(from, level);
        const size_t cap = capacity(level);
        if (l[0] < cap) {
            l[++l[0]] = to;
            return;
        }
        std::vector<Hit> candidates;
        candidates.reserve(cap + 1);
        const float* v = vector(from);
        candidates.push_back({dot(v, vector(to), dim_), to});
        for (size_t i = 1; i <= cap; ++i) candidates.push_back({dot(v, vector(l[i]), dim_), l[i]});
        std::sort(candidates.begin(), candidates.end(), std::greater<Hit>());
        set_links(from, level, select_diverse(candidates, cap));
    }

    template <class Queue>
    static std::vector<Hit> drain(Queue& queue) {
        std::vector<Hit> out(queue.size());
        for (size_t i = out.size(); i-- > 0; queue.pop()) out[i] = queue.top();
        return out;
    }

    std::unique_ptr<VisitedSet> borrow_visited() const {
        std::lock_guard<std::mutex> guard(pool_lock_);
        if (pool_.empty()) return std::make_unique<VisitedSet>();
        auto v = std::move(pool_.back());
        pool_.pop_back();
        return v;
    }
    void give_back(std::unique_ptr<VisitedSet> v) const {
        std::lock_guard<std::mutex> guard(pool_lock_);
        pool_.push_back(std::move(v));
    }

    // A damaged file must not be able to send a search out of bounds.
    void check_links(const std::string& path) const {
        if (size() && levels_[entry_] != max_level_) throw std::runtime_error(path + " is damaged");
        for (uint32_t id = 0; id < size(); ++id) {
            for (int level = 0; level <= levels_[id]; ++level) {
                const uint32_t* l = links(id, level);
                bool ok = l[0] <= capacity(level);
                for (uint32_t i = 1; ok && i <= l[0]; ++i)
                    ok = l[i] < size() && levels_[l[i]] >= level;
                if (!ok) throw std::runtime_error(path + " is damaged");
            }
        }
    }

    template <class T>
    static void write_all(std::ofstream& out, const std::vector<T>& v) {
        out.write(reinterpret_cast<const char*>(v.data()), std::streamsize(v.size() * sizeof(T)));
    }
    template <class T>
    static void read_all(std::ifstream& in, std::vector<T>& v) {
        in.read(reinterpret_cast<char*>(v.data()), std::streamsize(v.size() * sizeof(T)));
    }
};

}  // namespace hopscotch
