/* Hash table from key bytes to the location of the key's newest record. */
#ifndef LOGKV_INDEX_H
#define LOGKV_INDEX_H

#include <stddef.h>
#include <stdint.h>

typedef struct {
    char    *key;    /* owned copy; NULL marks an empty slot */
    uint32_t klen;
    uint32_t vlen;
    uint64_t hash;
    uint64_t offset; /* where the record starts in the log */
} index_entry;

typedef struct {
    index_entry *slots;
    size_t       cap;   /* zero or a power of two */
    size_t       count;
} kv_index;

void         index_free(kv_index *ix);
index_entry *index_find(const kv_index *ix, const void *key, size_t klen);

/* Finds the key, or adds it with offset 0. NULL means out of memory. The
 * pointer is valid until the next insert or remove. */
index_entry *index_insert(kv_index *ix, const void *key, size_t klen);
void         index_remove(kv_index *ix, index_entry *e);

#endif
