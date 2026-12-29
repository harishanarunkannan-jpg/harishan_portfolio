/* Usage: bench [FILE]. Creates FILE (default ./bench.db) and removes it. */
#define _POSIX_C_SOURCE 200809L

#include "../src/kv.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

enum { N = 1000000, SYNCED = 2000, VALUE = 100 };

static double now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}

static void must(kv_status s)
{
    if (s != KV_OK) {
        fprintf(stderr, "bench: %s\n", kv_strerror(s));
        exit(1);
    }
}

static void report(const char *what, int ops, double start)
{
    double t = now() - start;
    printf("%-28s %8d ops  %7.3f s  %10.0f ops/s\n", what, ops, t, ops / t);
}

int main(int argc, char **argv)
{
    const char *path = argc > 1 ? argv[1] : "bench.db";
    char key[32], val[VALUE], *got;
    size_t len;
    kv *db;

    if (access(path, F_OK) == 0) {
        fprintf(stderr, "bench: %s already exists\n", path);
        return 1;
    }
    memset(val, 'v', sizeof val);

    must(kv_open(path, 0, &db));
    double t = now();
    for (int i = 0; i < N; i++) {
        int n = snprintf(key, sizeof key, "user:%08d", i);
        must(kv_put(db, key, (size_t)n, val, sizeof val));
    }
    must(kv_sync(db));
    report("put, one sync at the end", N, t);

    srand(1);
    t = now();
    for (int i = 0; i < N; i++) {
        int n = snprintf(key, sizeof key, "user:%08d", rand() % N);
        must(kv_get(db, key, (size_t)n, &got, &len));
        free(got);
    }
    report("get, random (cached file)", N, t);
    must(kv_close(db));

    t = now();
    must(kv_open(path, 1, &db));
    report("reopen, records replayed", N, t);

    t = now();
    for (int i = 0; i < SYNCED; i++) {
        int n = snprintf(key, sizeof key, "user:%08d", i);
        must(kv_put(db, key, (size_t)n, val, sizeof val));
    }
    report("put, sync every write", SYNCED, t);
    must(kv_close(db));
    unlink(path);
    return 0;
}
