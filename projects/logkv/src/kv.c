/*
 * File layout (all integers little-endian):
 *
 *   8 bytes   magic "LOGKV\0\0\1"
 *   records   key length | value length | body CRC | header CRC | key | value
 *             (4 bytes)    (4 bytes)      (4)        (4)
 *
 * A delete is a record whose value length is TOMBSTONE. The header has its own
 * CRC so that a damaged length is noticed instead of being followed.
 */
#define _DEFAULT_SOURCE
#define _DARWIN_C_SOURCE
#define _XOPEN_SOURCE 700

#include "kv.h"
#include "crc32.h"
#include "index.h"

#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>

#define MAGIC_SIZE  8
#define HEADER_SIZE 16
#define TOMBSTONE   0xFFFFFFFFu

static const char MAGIC[MAGIC_SIZE] = { 'L', 'O', 'G', 'K', 'V', 0, 0, 1 };

struct kv {
    int            fd;
    int            sync_writes;
    int            failed;
    char          *path;     /* absolute, symlinks resolved */
    char          *tmp_path; /* compaction output */
    uint64_t       end;      /* where the next record goes */
    uint64_t       live_bytes;
    uint64_t       recovered_bytes;
    kv_index       index;
    unsigned char *buf;      /* scratch space for one record */
    size_t         buf_cap;
};

typedef struct {
    uint32_t klen, vlen, body_crc;
} record_header;

/* ---- small helpers ---- */

static void put_u32(unsigned char *p, uint32_t v)
{
    for (int i = 0; i < 4; i++)
        p[i] = (unsigned char)(v >> (8 * i));
}

static uint32_t get_u32(const unsigned char *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 |
           (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static uint64_t record_size(uint32_t klen, uint32_t vlen)
{
    return (uint64_t)HEADER_SIZE + klen + (vlen == TOMBSTONE ? 0 : vlen);
}

static void encode_header(unsigned char *p, record_header h)
{
    put_u32(p, h.klen);
    put_u32(p + 4, h.vlen);
    put_u32(p + 8, h.body_crc);
    put_u32(p + 12, crc32_update(0, p, 12));
}

static int decode_header(const unsigned char *p, record_header *h)
{
    if (get_u32(p + 12) != crc32_update(0, p, 12))
        return -1;
    h->klen = get_u32(p);
    h->vlen = get_u32(p + 4);
    h->body_crc = get_u32(p + 8);
    if (h->klen == 0 || h->klen > KV_MAX_KEY)
        return -1;
    return h->vlen <= KV_MAX_VALUE || h->vlen == TOMBSTONE ? 0 : -1;
}

/* write() may store fewer bytes than asked, so keep going until all are in. */
static int write_all(int fd, const void *data, size_t len, uint64_t off)
{
    const unsigned char *p = data;

    while (len) {
        ssize_t n = pwrite(fd, p, len, (off_t)off);
        if (n < 0 && errno == EINTR)
            continue;
        if (n <= 0)
            return -1;
        p += n;
        len -= (size_t)n;
        off += (uint64_t)n;
    }
    return 0;
}

static int read_all(int fd, void *data, size_t len, uint64_t off)
{
    unsigned char *p = data;

    while (len) {
        ssize_t n = pread(fd, p, len, (off_t)off);
        if (n < 0 && errno == EINTR)
            continue;
        if (n <= 0) {
            if (n == 0)
                errno = EIO; /* the file is shorter than the index says */
            return -1;
        }
        p += n;
        len -= (size_t)n;
        off += (uint64_t)n;
    }
    return 0;
}

static int reserve(kv *db, size_t size)
{
    if (size <= db->buf_cap)
        return 0;
    size_t cap = db->buf_cap ? db->buf_cap : 256;
    while (cap < size)
        cap *= 2;
    unsigned char *p = realloc(db->buf, cap);
    if (!p)
        return -1;
    db->buf = p;
    db->buf_cap = cap;
    return 0;
}

/* A new or renamed file survives a power cut only once its directory entry
 * has been synced as well. */
static int sync_parent(const char *path)
{
    char *dir = strdup(path);
    if (!dir)
        return -1;
    char *slash = strrchr(dir, '/');
    slash[slash == dir] = '\0'; /* keep the slash if the parent is "/" */

    int fd = open(dir, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    int rc = fd < 0 ? -1 : fsync(fd);
    if (fd >= 0)
        close(fd);
    free(dir);
    return rc;
}

/* ---- opening and recovery ---- */

static int rest_is_zero(FILE *f, const unsigned char *head, size_t len)
{
    for (size_t i = 0; i < len; i++)
        if (head[i])
            return 0;
    int c;
    while ((c = getc(f)) != EOF)
        if (c)
            return 0;
    return !ferror(f);
}

/*
 * Reads the log from the start and rebuilds the index. A crash during a write
 * can only damage the end of the log, so:
 *   - an unfinished last record is dropped (kv_open truncates the file), but
 *   - damage with more data after it is reported as KV_ERR_CORRUPT, because
 *     truncating there would throw away good records.
 */
static kv_status replay(kv *db, FILE *f, uint64_t file_size)
{
    uint64_t off = MAGIC_SIZE;

    while (off < file_size) {
        unsigned char head[HEADER_SIZE];
        record_header h;
        uint64_t left = file_size - off;

        if (left < HEADER_SIZE)
            break;
        if (fread(head, 1, HEADER_SIZE, f) != HEADER_SIZE)
            return KV_ERR_IO;
        if (decode_header(head, &h) != 0) {
            /* After a power cut a file can have grown with its new blocks
             * still full of zeros. That is an unfinished write too. */
            if (rest_is_zero(f, head, HEADER_SIZE))
                break;
            return ferror(f) ? KV_ERR_IO : KV_ERR_CORRUPT;
        }

        uint64_t size = record_size(h.klen, h.vlen);
        size_t body = (size_t)(size - HEADER_SIZE);
        if (size > left)
            break;
        if (reserve(db, body) != 0)
            return KV_ERR_NOMEM;
        if (fread(db->buf, 1, body, f) != body)
            return KV_ERR_IO;
        if (crc32_update(0, db->buf, body) != h.body_crc) {
            if (size == left)
                break;
            return KV_ERR_CORRUPT;
        }

        index_entry *e = index_find(&db->index, db->buf, h.klen);
        if (e)
            db->live_bytes -= record_size(e->klen, e->vlen);
        if (h.vlen == TOMBSTONE) {
            if (e)
                index_remove(&db->index, e);
        } else {
            e = index_insert(&db->index, db->buf, h.klen);
            if (!e)
                return KV_ERR_NOMEM;
            e->vlen = h.vlen;
            e->offset = off;
            db->live_bytes += size;
        }
        off += size;
    }
    db->end = off;
    return KV_OK;
}

static kv_status load(kv *db)
{
    struct stat st;
    if (fstat(db->fd, &st) != 0)
        return KV_ERR_IO;
    uint64_t size = (uint64_t)st.st_size;

    char magic[MAGIC_SIZE];
    size_t have = size < MAGIC_SIZE ? (size_t)size : MAGIC_SIZE;
    if (read_all(db->fd, magic, have, 0) != 0)
        return KV_ERR_IO;
    if (memcmp(magic, MAGIC, have) != 0)
        return KV_ERR_CORRUPT; /* someone else's file: leave it alone */

    db->live_bytes = MAGIC_SIZE;
    if (have < MAGIC_SIZE) { /* new, or a crash while it was being created */
        if (write_all(db->fd, MAGIC, MAGIC_SIZE, 0) != 0 ||
            fsync(db->fd) != 0 || sync_parent(db->path) != 0)
            return KV_ERR_IO;
        db->end = MAGIC_SIZE;
        return KV_OK;
    }

    int fd = dup(db->fd);
    FILE *f = fd < 0 ? NULL : fdopen(fd, "rb");
    if (!f) {
        if (fd >= 0)
            close(fd);
        return KV_ERR_IO;
    }
    kv_status s = fseeko(f, MAGIC_SIZE, SEEK_SET) != 0 ? KV_ERR_IO
                                                      : replay(db, f, size);
    fclose(f);
    if (s != KV_OK)
        return s;

    if (db->end < size) {
        if (ftruncate(db->fd, (off_t)db->end) != 0 || fsync(db->fd) != 0)
            return KV_ERR_IO;
        db->recovered_bytes = size - db->end;
    }
    return KV_OK;
}

/* Opens and locks the file. If a compaction in another process replaced the
 * file between our open and our lock, we hold the old one, so try again. */
static kv_status open_locked(const char *path, int *out)
{
    for (;;) {
        struct stat mine, current;
        int fd = open(path, O_RDWR | O_CREAT | O_CLOEXEC, 0644);
        if (fd < 0)
            return KV_ERR_IO;
        if (flock(fd, LOCK_EX | LOCK_NB) != 0) {
            kv_status s = errno == EWOULDBLOCK ? KV_ERR_LOCKED : KV_ERR_IO;
            close(fd);
            return s;
        }
        if (fstat(fd, &mine) == 0 && stat(path, &current) == 0 &&
            mine.st_ino == current.st_ino && mine.st_dev == current.st_dev) {
            *out = fd;
            return KV_OK;
        }
        close(fd);
    }
}

static void destroy(kv *db)
{
    if (db->fd >= 0)
        close(db->fd); /* also releases the lock */
    index_free(&db->index);
    free(db->path);
    free(db->tmp_path);
    free(db->buf);
    free(db);
}

kv_status kv_open(const char *path, int sync_writes, kv **out)
{
    *out = NULL;
    kv *db = calloc(1, sizeof *db);
    if (!db)
        return KV_ERR_NOMEM;
    db->fd = -1;
    db->sync_writes = sync_writes;

    kv_status s = open_locked(path, &db->fd);
    if (s == KV_OK) {
        db->path = realpath(path, NULL);
        if (!db->path)
            s = KV_ERR_IO;
    }
    if (s == KV_OK) {
        size_t n = strlen(db->path) + sizeof ".compact";
        db->tmp_path = malloc(n);
        if (db->tmp_path)
            snprintf(db->tmp_path, n, "%s.compact", db->path);
        else
            s = KV_ERR_NOMEM;
    }
    if (s == KV_OK)
        s = load(db);
    if (s != KV_OK) {
        int saved = errno;
        destroy(db);
        errno = saved;
        return s;
    }
    *out = db;
    return KV_OK;
}

kv_status kv_close(kv *db)
{
    if (!db)
        return KV_OK;
    kv_status s = kv_sync(db);
    destroy(db);
    return s;
}

/* ---- reads and writes ---- */

kv_status kv_sync(kv *db)
{
    if (db->failed)
        return KV_ERR_FAILED;
    if (fsync(db->fd) != 0) {
        /* The kernel may have dropped the unwritten data, so a second fsync
         * could "succeed" without it. Stop accepting writes instead. */
        db->failed = 1;
        return KV_ERR_IO;
    }
    return KV_OK;
}

static kv_status append(kv *db, const void *key, uint32_t klen,
                        const void *val, uint32_t vlen, uint64_t *offset)
{
    size_t size = (size_t)record_size(klen, vlen);
    if (reserve(db, size) != 0)
        return KV_ERR_NOMEM;

    unsigned char *body = db->buf + HEADER_SIZE;
    memcpy(body, key, klen);
    if (size > HEADER_SIZE + (size_t)klen)
        memcpy(body + klen, val, vlen);
    record_header h = { klen, vlen, crc32_update(0, body, size - HEADER_SIZE) };
    encode_header(db->buf, h);

    if (write_all(db->fd, db->buf, size, db->end) != 0) {
        /* Disk full, for example. Remove the partial record so that the log
         * still ends on a record boundary. */
        int saved = errno;
        if (ftruncate(db->fd, (off_t)db->end) != 0)
            db->failed = 1;
        errno = saved;
        return KV_ERR_IO;
    }
    *offset = db->end;
    db->end += size;
    return db->sync_writes ? kv_sync(db) : KV_OK;
}

kv_status kv_put(kv *db, const void *key, size_t klen,
                 const void *val, size_t vlen)
{
    if (klen == 0 || klen > KV_MAX_KEY || vlen > KV_MAX_VALUE)
        return KV_ERR_ARG;
    if (db->failed)
        return KV_ERR_FAILED;

    /* Get the memory first: after the disk write nothing else can fail. */
    index_entry *e = index_insert(&db->index, key, klen);
    if (!e)
        return KV_ERR_NOMEM;
    int is_new = e->offset == 0; /* offset 0 holds the magic, never a record */

    uint64_t offset;
    kv_status s = append(db, key, (uint32_t)klen, val, (uint32_t)vlen, &offset);
    if (s != KV_OK) {
        if (is_new)
            index_remove(&db->index, e);
        return s;
    }
    if (!is_new)
        db->live_bytes -= record_size(e->klen, e->vlen);
    e->vlen = (uint32_t)vlen;
    e->offset = offset;
    db->live_bytes += record_size(e->klen, e->vlen);
    return KV_OK;
}

kv_status kv_delete(kv *db, const void *key, size_t klen)
{
    if (klen == 0 || klen > KV_MAX_KEY)
        return KV_ERR_ARG;
    if (db->failed)
        return KV_ERR_FAILED;
    index_entry *e = index_find(&db->index, key, klen);
    if (!e)
        return KV_NOT_FOUND;

    uint64_t offset;
    kv_status s = append(db, key, (uint32_t)klen, NULL, TOMBSTONE, &offset);
    if (s != KV_OK)
        return s;
    db->live_bytes -= record_size(e->klen, e->vlen);
    index_remove(&db->index, e);
    return KV_OK;
}

/* Loads the entry's whole record into db->buf and checks it. */
static kv_status read_record(kv *db, const index_entry *e)
{
    size_t size = (size_t)record_size(e->klen, e->vlen);
    record_header h;

    if (reserve(db, size) != 0)
        return KV_ERR_NOMEM;
    if (read_all(db->fd, db->buf, size, e->offset) != 0)
        return KV_ERR_IO;
    if (decode_header(db->buf, &h) != 0 ||
        h.klen != e->klen || h.vlen != e->vlen ||
        crc32_update(0, db->buf + HEADER_SIZE, size - HEADER_SIZE) != h.body_crc)
        return KV_ERR_CORRUPT;
    return KV_OK;
}

kv_status kv_get(kv *db, const void *key, size_t klen,
                 char **val, size_t *vlen)
{
    *val = NULL;
    *vlen = 0;
    if (klen == 0 || klen > KV_MAX_KEY)
        return KV_ERR_ARG;
    const index_entry *e = index_find(&db->index, key, klen);
    if (!e)
        return KV_NOT_FOUND;

    kv_status s = read_record(db, e);
    if (s != KV_OK)
        return s;
    char *copy = malloc((size_t)e->vlen + 1);
    if (!copy)
        return KV_ERR_NOMEM;
    memcpy(copy, db->buf + HEADER_SIZE + e->klen, e->vlen);
    copy[e->vlen] = '\0';
    *val = copy;
    *vlen = e->vlen;
    return KV_OK;
}

/* ---- compaction ---- */

/* Copies every live record to fd, noting each one's new offset by slot. */
static kv_status copy_live(kv *db, int fd, uint64_t *offsets, uint64_t *end)
{
    uint64_t off = MAGIC_SIZE;

    if (write_all(fd, MAGIC, MAGIC_SIZE, 0) != 0)
        return KV_ERR_IO;
    for (size_t i = 0; i < db->index.cap; i++) {
        const index_entry *e = &db->index.slots[i];
        if (!e->key)
            continue;
        kv_status s = read_record(db, e);
        if (s != KV_OK)
            return s;
        uint64_t size = record_size(e->klen, e->vlen);
        if (write_all(fd, db->buf, (size_t)size, off) != 0)
            return KV_ERR_IO;
        offsets[i] = off;
        off += size;
    }
    *end = off;
    return KV_OK;
}

/*
 * The new log is complete and synced before rename() puts it in place, and
 * rename() is atomic. A crash at any point leaves either the old log or the
 * new one, and both hold the same data.
 */
kv_status kv_compact(kv *db)
{
    if (db->failed)
        return KV_ERR_FAILED;

    struct stat st;
    uint64_t end = 0;
    kv_status s = KV_ERR_IO;
    uint64_t *offsets = calloc(db->index.cap + 1, sizeof *offsets);
    if (!offsets)
        return KV_ERR_NOMEM;

    int fd = open(db->tmp_path, O_RDWR | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
    if (fd < 0)
        goto fail;
    /* Lock the new file before it becomes visible under the store's name. */
    if (flock(fd, LOCK_EX | LOCK_NB) != 0 ||
        fstat(db->fd, &st) != 0 || fchmod(fd, st.st_mode & 0777) != 0)
        goto fail;
    s = copy_live(db, fd, offsets, &end);
    if (s != KV_OK)
        goto fail;
    if (fsync(fd) != 0 || rename(db->tmp_path, db->path) != 0) {
        s = KV_ERR_IO;
        goto fail;
    }

    close(db->fd);
    db->fd = fd;
    db->end = end;
    for (size_t i = 0; i < db->index.cap; i++)
        if (db->index.slots[i].key)
            db->index.slots[i].offset = offsets[i];
    free(offsets);

    if (sync_parent(db->path) != 0) {
        /* The rename might not survive a power cut, and later writes would be
         * lost with it. */
        db->failed = 1;
        return KV_ERR_IO;
    }
    return KV_OK;

fail:;
    int saved = errno;
    if (fd >= 0) {
        close(fd);
        unlink(db->tmp_path);
    }
    free(offsets);
    errno = saved;
    return s;
}

/* ---- everything else ---- */

void kv_each(const kv *db, kv_visit fn, void *ctx)
{
    for (size_t i = 0; i < db->index.cap; i++) {
        const index_entry *e = &db->index.slots[i];
        if (e->key && fn(e->key, e->klen, e->vlen, ctx))
            return;
    }
}

kv_stats kv_get_stats(const kv *db)
{
    return (kv_stats){ db->index.count, db->end, db->live_bytes,
                       db->recovered_bytes };
}

const char *kv_strerror(kv_status s)
{
    switch (s) {
    case KV_OK:          return "ok";
    case KV_NOT_FOUND:   return "key not found";
    case KV_ERR_IO:      return "I/O error";
    case KV_ERR_NOMEM:   return "out of memory";
    case KV_ERR_ARG:     return "invalid key or value size";
    case KV_ERR_CORRUPT: return "corrupt data, or not a LogKV file";
    case KV_ERR_LOCKED:  return "store is open in another process";
    case KV_ERR_FAILED:  return "store is read-only after a write error";
    }
    return "unknown error";
}
