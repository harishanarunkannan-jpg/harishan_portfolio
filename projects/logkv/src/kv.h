/*
 * LogKV: a small persistent key-value store.
 *
 * Every change is appended to one log file. A hash table in memory maps each
 * live key to the position of its newest record in that file.
 * Keys and values are arbitrary bytes. A handle must not be shared by threads.
 */
#ifndef LOGKV_KV_H
#define LOGKV_KV_H

#include <stddef.h>
#include <stdint.h>

#define KV_MAX_KEY   (64u * 1024u)
#define KV_MAX_VALUE (16u * 1024u * 1024u)

typedef enum {
    KV_OK = 0,
    KV_NOT_FOUND,
    KV_ERR_IO,      /* a system call failed; errno has the reason */
    KV_ERR_NOMEM,
    KV_ERR_ARG,     /* empty key, or key/value over the size limit */
    KV_ERR_CORRUPT, /* a checksum failed, or this is not a LogKV file */
    KV_ERR_LOCKED,  /* another process has the store open */
    KV_ERR_FAILED   /* an earlier write error made this handle read-only */
} kv_status;

typedef struct kv kv;

typedef struct {
    size_t   keys;            /* live keys */
    uint64_t file_bytes;      /* size of the log */
    uint64_t live_bytes;      /* size the log would have after compaction */
    uint64_t recovered_bytes; /* unfinished tail removed by kv_open */
} kv_stats;

/* If sync_writes is nonzero, each put and delete is on disk (fsync) before it
 * returns. Otherwise call kv_sync at the points that matter. */
kv_status kv_open(const char *path, int sync_writes, kv **out);

/* Always frees the handle, even when the final sync reports an error. */
kv_status kv_close(kv *db);

kv_status kv_put(kv *db, const void *key, size_t klen,
                 const void *val, size_t vlen);

/* On KV_OK, *val is a malloc'd copy that the caller frees. It has an extra
 * '\0' after the last byte, so text values can be used as C strings. */
kv_status kv_get(kv *db, const void *key, size_t klen,
                 char **val, size_t *vlen);

kv_status kv_delete(kv *db, const void *key, size_t klen);
kv_status kv_sync(kv *db);

/* Rewrites the log with only the live records, then swaps it in atomically. */
kv_status kv_compact(kv *db);

/* Calls fn once per live key, in no particular order. A nonzero return from
 * fn stops the loop. fn must not modify the store. */
typedef int (*kv_visit)(const void *key, size_t klen, size_t vlen, void *ctx);
void kv_each(const kv *db, kv_visit fn, void *ctx);

kv_stats    kv_get_stats(const kv *db);
const char *kv_strerror(kv_status s);

#endif
