/* Command-line front end: logkv FILE COMMAND [ARGS] */
#include "kv.h"

#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int usage(void)
{
    fputs("usage: logkv FILE set KEY VALUE\n"
          "       logkv FILE get KEY\n"
          "       logkv FILE del KEY\n"
          "       logkv FILE list\n"
          "       logkv FILE stats\n"
          "       logkv FILE compact\n", stderr);
    return 2;
}

static int print_key(const void *key, size_t klen, size_t vlen, void *ctx)
{
    (void)ctx;
    fwrite(key, 1, klen, stdout);
    printf("\t%zu bytes\n", vlen);
    return 0;
}

static void print_stats(const kv *db)
{
    kv_stats st = kv_get_stats(db);
    printf("keys:        %zu\n", st.keys);
    printf("file size:   %llu bytes\n", (unsigned long long)st.file_bytes);
    printf("reclaimable: %llu bytes\n",
           (unsigned long long)(st.file_bytes - st.live_bytes));
}

static kv_status run(kv *db, char **argv)
{
    const char *cmd = argv[2], *key = argv[3];

    if (!strcmp(cmd, "set"))
        return kv_put(db, key, strlen(key), argv[4], strlen(argv[4]));
    if (!strcmp(cmd, "del"))
        return kv_delete(db, key, strlen(key));
    if (!strcmp(cmd, "compact"))
        return kv_compact(db);
    if (!strcmp(cmd, "get")) {
        char *val;
        size_t len;
        kv_status s = kv_get(db, key, strlen(key), &val, &len);
        if (s == KV_OK) {
            fwrite(val, 1, len, stdout);
            putchar('\n');
        }
        free(val);
        return s;
    }
    if (!strcmp(cmd, "list"))
        kv_each(db, print_key, NULL);
    else
        print_stats(db);
    return KV_OK;
}

static int report(kv_status s)
{
    if (s == KV_OK)
        return 0;
    fprintf(stderr, "logkv: %s", kv_strerror(s));
    if (s == KV_ERR_IO)
        fprintf(stderr, ": %s", strerror(errno));
    fputc('\n', stderr);
    return 1;
}

int main(int argc, char **argv)
{
    static const struct { const char *name; int argc; } commands[] = {
        { "set", 5 }, { "get", 4 }, { "del", 4 },
        { "list", 3 }, { "stats", 3 }, { "compact", 3 },
    };
    int valid = 0;

    for (size_t i = 0; argc >= 3 && i < sizeof commands / sizeof *commands; i++)
        if (!strcmp(argv[2], commands[i].name))
            valid = argc == commands[i].argc;
    if (!valid)
        return usage();

    kv *db;
    kv_status s = kv_open(argv[1], 1, &db);
    if (s != KV_OK)
        return report(s);
    if (kv_get_stats(db).recovered_bytes)
        fprintf(stderr, "logkv: removed an unfinished write of %llu bytes\n",
                (unsigned long long)kv_get_stats(db).recovered_bytes);

    int rc = report(run(db, argv));
    int close_rc = report(kv_close(db));
    return rc ? rc : close_rc;
}
