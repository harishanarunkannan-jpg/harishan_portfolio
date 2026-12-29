#include "index.h"

#include <stdlib.h>
#include <string.h>

/* 64-bit FNV-1a */
static uint64_t hash_bytes(const void *data, size_t len)
{
    const unsigned char *p = data;
    uint64_t h = 14695981039346656037ull;

    while (len--) {
        h ^= *p++;
        h *= 1099511628211ull;
    }
    return h;
}

/* Linear probing: the slot holding the key, or the empty slot where it would
 * go. The table is never full, so the loop always ends. */
static size_t probe(const kv_index *ix, uint64_t hash,
                    const void *key, size_t klen)
{
    size_t mask = ix->cap - 1;
    size_t i = hash & mask;

    while (ix->slots[i].key) {
        const index_entry *e = &ix->slots[i];
        if (e->hash == hash && e->klen == klen && !memcmp(e->key, key, klen))
            break;
        i = (i + 1) & mask;
    }
    return i;
}

static int grow(kv_index *ix)
{
    size_t cap = ix->cap ? ix->cap * 2 : 64;
    index_entry *slots = calloc(cap, sizeof *slots);

    if (!slots)
        return -1;
    for (size_t i = 0; i < ix->cap; i++) {
        if (!ix->slots[i].key)
            continue;
        size_t j = ix->slots[i].hash & (cap - 1);
        while (slots[j].key)
            j = (j + 1) & (cap - 1);
        slots[j] = ix->slots[i];
    }
    free(ix->slots);
    ix->slots = slots;
    ix->cap = cap;
    return 0;
}

void index_free(kv_index *ix)
{
    for (size_t i = 0; i < ix->cap; i++)
        free(ix->slots[i].key);
    free(ix->slots);
    memset(ix, 0, sizeof *ix);
}

index_entry *index_find(const kv_index *ix, const void *key, size_t klen)
{
    if (!ix->cap)
        return NULL;
    index_entry *e = &ix->slots[probe(ix, hash_bytes(key, klen), key, klen)];
    return e->key ? e : NULL;
}

index_entry *index_insert(kv_index *ix, const void *key, size_t klen)
{
    index_entry *found = index_find(ix, key, klen);
    if (found)
        return found;

    /* Keep the table at most 70% full so that probe runs stay short. */
    if ((ix->count + 1) * 10 > ix->cap * 7 && grow(ix) != 0)
        return NULL;

    char *copy = malloc(klen);
    if (!copy)
        return NULL;
    memcpy(copy, key, klen);

    uint64_t hash = hash_bytes(key, klen);
    index_entry *e = &ix->slots[probe(ix, hash, key, klen)];
    *e = (index_entry){ .key = copy, .klen = (uint32_t)klen, .hash = hash };
    ix->count++;
    return e;
}

/* Simply emptying the slot would cut the probe run and hide the keys after it.
 * Instead, pull later entries back into the hole where their probe allows. */
void index_remove(kv_index *ix, index_entry *e)
{
    size_t mask = ix->cap - 1;
    size_t hole = (size_t)(e - ix->slots);

    free(e->key);
    for (size_t j = (hole + 1) & mask; ix->slots[j].key; j = (j + 1) & mask) {
        size_t home = ix->slots[j].hash & mask;
        if (((j - home) & mask) >= ((j - hole) & mask)) {
            ix->slots[hole] = ix->slots[j];
            hole = j;
        }
    }
    memset(&ix->slots[hole], 0, sizeof ix->slots[hole]);
    ix->count--;
}
