/* Test suite: no framework, just a CHECK macro and one function per behaviour.
 * Everything runs in a fresh directory under /tmp. */
#define _DEFAULT_SOURCE
#define _DARWIN_C_SOURCE
#define _XOPEN_SOURCE 700

#include "../src/crc32.h"
#include "../src/kv.h"

#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

#define DB "test.db"

static unsigned long checks, failures;

#define CHECK(cond) do {                                                 \
        checks++;                                                        \
        if (!(cond)) {                                                   \
            failures++;                                                  \
            if (failures <= 20)                                          \
                fprintf(stderr, "%s:%d: failed: %s\n",                   \
                        __FILE__, __LINE__, #cond);                      \
        }                                                                \
    } while (0)

/* ---- helpers ---- */

static kv *open_db(void)
{
    kv *db;
    kv_status s = kv_open(DB, 0, &db);
    if (s != KV_OK) {
        fprintf(stderr, "cannot open the test store: %s\n", kv_strerror(s));
        exit(1);
    }
    return db;
}

static kv_status put(kv *db, const char *k, const char *v)
{
    return kv_put(db, k, strlen(k), v, strlen(v));
}

/* v == NULL means that the key must be absent. */
static int has(kv *db, const char *k, const char *v)
{
    char *got;
    size_t len;
    kv_status s = kv_get(db, k, strlen(k), &got, &len);
    int ok = v ? s == KV_OK && len == strlen(v) && !memcmp(got, v, len)
               : s == KV_NOT_FOUND;
    free(got);
    return ok;
}

static unsigned char *slurp(size_t *len)
{
    FILE *f = fopen(DB, "rb");
    unsigned char *data = malloc(1 << 20);
    if (!f || !data)
        abort();
    *len = fread(data, 1, 1 << 20, f);
    fclose(f);
    return data;
}

static void spill(const void *data, size_t len)
{
    FILE *f = fopen(DB, "wb");
    if (!f || fwrite(data, 1, len, f) != len || fclose(f) != 0)
        abort();
}

/* ---- basic behaviour ---- */

static void test_crc_known_value(void)
{
    CHECK(crc32_update(0, "123456789", 9) == 0xCBF43926u);
    CHECK(crc32_update(crc32_update(0, "1234", 4), "56789", 5) == 0xCBF43926u);
}

static void test_put_get_delete(void)
{
    kv *db = open_db();
    CHECK(has(db, "a", NULL));
    CHECK(put(db, "a", "1") == KV_OK);
    CHECK(put(db, "b", "2") == KV_OK);
    CHECK(has(db, "a", "1"));
    CHECK(put(db, "a", "longer value") == KV_OK);
    CHECK(has(db, "a", "longer value"));
    CHECK(kv_get_stats(db).keys == 2);
    CHECK(kv_delete(db, "a", 1) == KV_OK);
    CHECK(kv_delete(db, "a", 1) == KV_NOT_FOUND);
    CHECK(has(db, "a", NULL));
    CHECK(has(db, "b", "2"));
    CHECK(kv_close(db) == KV_OK);
}

static void test_data_survives_reopen(void)
{
    kv *db = open_db();
    put(db, "keep", "old");
    put(db, "keep", "new");
    put(db, "gone", "x");
    kv_delete(db, "gone", 4);
    kv_close(db);

    db = open_db();
    CHECK(has(db, "keep", "new"));
    CHECK(has(db, "gone", NULL));
    CHECK(kv_get_stats(db).keys == 1);
    CHECK(kv_get_stats(db).recovered_bytes == 0);
    kv_close(db);
}

static void test_binary_and_empty_values(void)
{
    static const char key[] = { 'k', 0, 'x' }, val[] = { 0, (char)0xFF, 0 };
    char *got;
    size_t len;
    kv *db = open_db();

    CHECK(kv_put(db, key, 3, val, 3) == KV_OK);
    CHECK(kv_put(db, key, 1, "", 0) == KV_OK);
    CHECK(kv_get(db, key, 3, &got, &len) == KV_OK);
    CHECK(len == 3 && !memcmp(got, val, 3));
    free(got);
    CHECK(has(db, "k", ""));
    kv_close(db);
}

static void test_size_limits(void)
{
    kv *db = open_db();
    char *big = calloc(1, KV_MAX_VALUE + 1u);
    char *got;
    size_t len;

    if (!big)
        abort();
    CHECK(kv_put(db, "", 0, "v", 1) == KV_ERR_ARG);
    CHECK(kv_put(db, big, KV_MAX_KEY + 1u, "v", 1) == KV_ERR_ARG);
    CHECK(kv_put(db, "k", 1, big, KV_MAX_VALUE + 1u) == KV_ERR_ARG);
    CHECK(kv_get_stats(db).keys == 0);
    CHECK(kv_put(db, big, KV_MAX_KEY, big, KV_MAX_VALUE) == KV_OK);
    kv_close(db);

    db = open_db();
    CHECK(kv_get(db, big, KV_MAX_KEY, &got, &len) == KV_OK);
    CHECK(len == KV_MAX_VALUE && !memcmp(got, big, len));
    free(got);
    free(big);
    kv_close(db);
}

static void test_second_open_is_refused(void)
{
    kv *db = open_db(), *other;
    CHECK(kv_open(DB, 0, &other) == KV_ERR_LOCKED);
    put(db, "a", "1");
    CHECK(kv_compact(db) == KV_OK);
    CHECK(kv_open(DB, 0, &other) == KV_ERR_LOCKED); /* the new file, too */
    kv_close(db);
    CHECK(kv_open(DB, 0, &other) == KV_OK);
    kv_close(other);
}

static void test_foreign_file_is_untouched(void)
{
    static const char *texts[] = { "hi", "My essay, not a database." };
    for (int i = 0; i < 2; i++) {
        kv *db;
        size_t len;
        spill(texts[i], strlen(texts[i]));
        CHECK(kv_open(DB, 0, &db) == KV_ERR_CORRUPT);
        unsigned char *after = slurp(&len);
        CHECK(len == strlen(texts[i]) && !memcmp(after, texts[i], len));
        free(after);
    }
}

static void test_compaction(void)
{
    kv *db = open_db();
    char v[32];
    for (int i = 0; i < 1000; i++) {
        snprintf(v, sizeof v, "version %d", i);
        put(db, "hot", v);
    }
    put(db, "gone", "x");
    kv_delete(db, "gone", 4);
    put(db, "cold", "c");

    uint64_t before = kv_get_stats(db).file_bytes;
    uint64_t expected = kv_get_stats(db).live_bytes;
    chmod(DB, 0640);
    CHECK(kv_compact(db) == KV_OK);
    CHECK(kv_get_stats(db).file_bytes == expected && expected < before);
    CHECK(has(db, "hot", "version 999"));
    CHECK(put(db, "after", "1") == KV_OK);
    kv_close(db);

    struct stat st;
    CHECK(stat(DB, &st) == 0 && (st.st_mode & 0777) == 0640);
    db = open_db();
    CHECK(has(db, "hot", "version 999"));
    CHECK(has(db, "cold", "c"));
    CHECK(has(db, "after", "1"));
    CHECK(has(db, "gone", NULL));
    kv_close(db);
}

/* ---- comparison with a simple model ---- */

/* Runs random operations on the store and on a plain array. After each step
 * the touched key must match, and at intervals every key must. */
static void test_random_operations_match_model(void)
{
    enum { KEYS = 300, STEPS = 60000 };
    static char model[KEYS][24];
    static int present[KEYS];
    size_t live = 0;
    kv *db = open_db();

    srand(2202);
    for (int step = 0; step < STEPS; step++) {
        int k = rand() % KEYS, op = rand() % 100;
        char key[16];
        snprintf(key, sizeof key, "key%d", k);

        if (op < 55) {
            snprintf(model[k], sizeof model[k], "%d", rand());
            live += !present[k];
            present[k] = 1;
            CHECK(put(db, key, model[k]) == KV_OK);
        } else if (op < 90) {
            kv_status want = present[k] ? KV_OK : KV_NOT_FOUND;
            CHECK(kv_delete(db, key, strlen(key)) == want);
            live -= (size_t)present[k];
            present[k] = 0;
        }
        CHECK(has(db, key, present[k] ? model[k] : NULL));

        if (step % 2000 == 1999) {
            if (step % 4000 == 3999)
                CHECK(kv_compact(db) == KV_OK);
            kv_close(db);
            db = open_db();
            CHECK(kv_get_stats(db).keys == live);
            for (int i = 0; i < KEYS; i++) {
                snprintf(key, sizeof key, "key%d", i);
                CHECK(has(db, key, present[i] ? model[i] : NULL));
            }
        }
    }
    kv_close(db);
}

/* ---- damaged files ---- */

enum { HISTORY = 12 };
static uint64_t ends[HISTORY + 1]; /* log size after n operations */

/* Operation n (from 0) sets key n%4, or deletes it when n is 6 or 9. */
static int is_delete(int n) { return n == 6 || n == 9; }

static void write_history(void)
{
    kv *db = open_db();
    ends[0] = kv_get_stats(db).file_bytes;
    for (int n = 0; n < HISTORY; n++) {
        char key[16], val[24];
        snprintf(key, sizeof key, "k%d", n % 4);
        snprintf(val, sizeof val, "value-%d", n);
        kv_status s = is_delete(n) ? kv_delete(db, key, strlen(key))
                                   : put(db, key, val);
        CHECK(s == KV_OK);
        ends[n + 1] = kv_get_stats(db).file_bytes;
    }
    kv_close(db);
}

/* Is the store exactly what it was after the first n operations? */
static int matches_prefix(kv *db, int n)
{
    for (int k = 0; k < 4; k++) {
        char key[16], val[24];
        int last = -1;
        for (int i = k; i < n; i += 4)
            last = i;
        snprintf(key, sizeof key, "k%d", k);
        snprintf(val, sizeof val, "value-%d", last);
        if (!has(db, key, last < 0 || is_delete(last) ? NULL : val))
            return 0;
    }
    return 1;
}

/* Cut the file at every possible byte, as a crash in mid-write would. Exactly
 * the operations that fit must come back, and the store must be writable. */
static void test_truncation_at_every_byte(void)
{
    size_t len;
    write_history();
    unsigned char *full = slurp(&len);

    for (size_t cut = 0; cut <= len; cut++) {
        int whole = 0;
        while (whole < HISTORY && ends[whole + 1] <= cut)
            whole++;
        spill(full, cut);
        kv *db = open_db();
        CHECK(matches_prefix(db, whole));
        CHECK(put(db, "new", "write") == KV_OK);
        kv_close(db);
        db = open_db();
        CHECK(kv_get_stats(db).recovered_bytes == 0);
        CHECK(matches_prefix(db, whole) && has(db, "new", "write"));
        kv_close(db);
    }
    free(full);
}

/* Flip every single bit in turn. The store must either refuse the file or, if
 * the damage is in the last record, drop just that record. */
static void test_every_bit_flip_is_detected(void)
{
    size_t len;
    write_history();
    unsigned char *data = slurp(&len);

    for (size_t bit = 0; bit < len * 8; bit++) {
        kv *db;
        data[bit / 8] ^= (unsigned char)(1u << (bit % 8));
        spill(data, len);
        kv_status s = kv_open(DB, 0, &db);
        if (s == KV_OK) {
            CHECK(bit / 8 >= ends[HISTORY - 1]);
            CHECK(matches_prefix(db, HISTORY - 1));
            kv_close(db);
        } else {
            CHECK(s == KV_ERR_CORRUPT);
        }
        data[bit / 8] ^= (unsigned char)(1u << (bit % 8));
    }
    free(data);
}

static void test_zero_filled_tail_is_dropped(void)
{
    size_t len;
    write_history();
    unsigned char *data = slurp(&len);
    memset(data + len, 0, 4096);
    spill(data, len + 4096);
    kv *db = open_db();
    CHECK(kv_get_stats(db).recovered_bytes == 4096);
    CHECK(matches_prefix(db, HISTORY));
    kv_close(db);
    free(data);
}

static void test_damage_while_open_is_detected(void)
{
    char *got;
    size_t len;
    kv *db = open_db();
    put(db, "a", "hello");
    int fd = open(DB, O_WRONLY);
    CHECK(pwrite(fd, "J", 1, (off_t)kv_get_stats(db).file_bytes - 5) == 1);
    close(fd);
    CHECK(kv_get(db, "a", 1, &got, &len) == KV_ERR_CORRUPT && got == NULL);
    CHECK(kv_compact(db) == KV_ERR_CORRUPT); /* and must not replace the log */
    CHECK(access(DB ".compact", F_OK) != 0);
    kv_close(db);
}

/* A file size limit makes write() stop part way, like a full disk. */
static void test_failed_write_is_rolled_back(void)
{
    struct rlimit old, low;
    char big[4096];
    kv *db = open_db();
    memset(big, 'x', sizeof big);
    put(db, "a", "1");
    uint64_t size = kv_get_stats(db).file_bytes;

    signal(SIGXFSZ, SIG_IGN);
    getrlimit(RLIMIT_FSIZE, &old);
    low = old;
    low.rlim_cur = size + 100;
    setrlimit(RLIMIT_FSIZE, &low);
    CHECK(kv_put(db, "b", 1, big, sizeof big) == KV_ERR_IO && errno == EFBIG);
    CHECK(kv_put(db, "a", 1, big, sizeof big) == KV_ERR_IO);
    setrlimit(RLIMIT_FSIZE, &old);

    CHECK(kv_get_stats(db).file_bytes == size && kv_get_stats(db).keys == 1);
    CHECK(has(db, "a", "1") && has(db, "b", NULL));
    CHECK(put(db, "b", "2") == KV_OK);
    kv_close(db);
    db = open_db();
    CHECK(has(db, "a", "1") && has(db, "b", "2"));
    kv_close(db);
}

/* ---- killing a real process ---- */

/* The child writes numbered values, reporting each one after the put returns,
 * and compacts often. The parent kills it with SIGKILL at a random moment.
 * Every reported write must be there afterwards. */
static void test_acknowledged_writes_survive_sigkill(void)
{
    enum { ROUNDS = 100, KEYS = 8 };
    int last = -1;

    srand(42);
    for (int round = 0; round < ROUNDS; round++) {
        int fds[2];
        if (pipe(fds) != 0)
            abort();
        fflush(NULL);
        pid_t pid = fork();
        if (pid < 0)
            abort();
        if (pid == 0) {
            kv *db;
            close(fds[0]);
            if (kv_open(DB, 1, &db) != KV_OK)
                _exit(1);
            for (int n = last + 1;; n++) {
                char key[16], val[16];
                snprintf(key, sizeof key, "k%d", n % KEYS);
                snprintf(val, sizeof val, "%d", n);
                if (put(db, key, val) != KV_OK ||
                    write(fds[1], &n, sizeof n) != sizeof n ||
                    (n % 5 == 0 && kv_compact(db) != KV_OK))
                    _exit(1);
            }
        }

        close(fds[1]);
        int n, status, acked = last;
        if (read(fds[0], &n, sizeof n) == sizeof n) /* it is up and running */
            acked = n;
        usleep((useconds_t)(rand() % 5000));
        kill(pid, SIGKILL);
        while (read(fds[0], &n, sizeof n) == sizeof n)
            acked = n;
        close(fds[0]);
        waitpid(pid, &status, 0);
        CHECK(WIFSIGNALED(status) && acked > last);

        /* One more write may have finished without being reported. */
        kv *db = open_db();
        char key[16], val[16];
        snprintf(key, sizeof key, "k%d", (acked + 1) % KEYS);
        snprintf(val, sizeof val, "%d", acked + 1);
        last = has(db, key, val) ? acked + 1 : acked;
        for (int i = last; i >= 0 && i > last - KEYS; i--) {
            snprintf(key, sizeof key, "k%d", i % KEYS);
            snprintf(val, sizeof val, "%d", i);
            CHECK(has(db, key, val));
        }
        kv_close(db);
    }
}

/* ---- runner ---- */

int main(void)
{
#define T(name) { #name, test_##name }
    static const struct { const char *name; void (*fn)(void); } tests[] = {
        T(crc_known_value),
        T(put_get_delete),
        T(data_survives_reopen),
        T(binary_and_empty_values),
        T(size_limits),
        T(second_open_is_refused),
        T(foreign_file_is_untouched),
        T(compaction),
        T(random_operations_match_model),
        T(truncation_at_every_byte),
        T(every_bit_flip_is_detected),
        T(zero_filled_tail_is_dropped),
        T(damage_while_open_is_detected),
        T(failed_write_is_rolled_back),
        T(acknowledged_writes_survive_sigkill),
    };
    size_t count = sizeof tests / sizeof *tests, passed = 0;
    char dir[] = "/tmp/logkv-test-XXXXXX";

    if (!mkdtemp(dir) || chdir(dir) != 0) {
        perror(dir);
        return 1;
    }
    for (size_t i = 0; i < count; i++) {
        unsigned long before = failures;
        unlink(DB);
        tests[i].fn();
        passed += failures == before;
        printf("%s %s\n", failures == before ? "ok  " : "FAIL", tests[i].name);
    }
    unlink(DB);
    unlink(DB ".compact");
    if (chdir("/") == 0)
        rmdir(dir);
    printf("%zu/%zu tests passed (%lu checks)\n", passed, count, checks);
    return failures != 0;
}
