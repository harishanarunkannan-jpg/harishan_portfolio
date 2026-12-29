# LogKV

A persistent key-value store written from scratch in C11, with no dependencies
beyond the C library and POSIX. It keeps its data intact when the program is
killed in the middle of a write.

```console
$ make
$ ./build/logkv demo.db set city London
$ ./build/logkv demo.db set city Brampton
$ ./build/logkv demo.db get city
Brampton
$ ./build/logkv demo.db stats
keys:        1
file size:   62 bytes
reclaimable: 26 bytes
$ ./build/logkv demo.db compact
```

It needs a C compiler and `make`. It has been tested on Linux with gcc and
clang. On Windows, use WSL.

## How it works

**Writes only append.** A put adds a record to the end of one log file, and a
delete adds a short marker record. Existing bytes are never overwritten, so a
crash can only damage the end of the file.

**Reads take one lookup.** A hash table in memory maps each key to the position
of its newest record. A get finds the position, reads that record and verifies
its checksum. This is the design of [Bitcask](https://riak.com/assets/bitcask-intro.pdf).

**Opening replays the log.** The hash table is rebuilt by reading the file from
the start. An unfinished record at the end is removed.

**Compaction reclaims space.** Live records are copied to a new file, which is
synced and then renamed over the old one. `rename` is atomic, so a crash leaves
one complete file or the other.

| File | Contents |
| --- | --- |
| `src/kv.c`, `src/kv.h` | file format, recovery, reads and writes, compaction |
| `src/index.c` | hash table: FNV-1a, linear probing, deletion without tombstones |
| `src/crc32.c` | checksum |
| `src/main.c` | command-line program |
| `tests/test_kv.c` | test suite |
| `bench/bench.c` | benchmark |

### Record format

```
key length | value length | body CRC | header CRC | key | value
 4 bytes      4 bytes       4 bytes    4 bytes
```

The header has its own checksum. With a single checksum, a damaged length field
in the middle of the file would look like an unfinished last record, and
recovery would delete every good record after it. With two, LogKV can tell the
cases apart: it repairs an unfinished tail, and refuses to open a file that is
damaged anywhere else.

## Tests

`make test` runs 15 tests in a few seconds. The more interesting ones:

- **Cut at every byte.** A log is truncated at each possible length. Exactly the
  operations that fit in the remaining file must come back.
- **Flip every bit.** Each bit of a log is flipped in turn. The damage must be
  detected every time, and wrong data must never be returned.
- **Kill the process.** A child process writes and compacts in a loop and is
  killed with `SIGKILL` at random moments, 100 times. Every write it had
  reported as finished must still be there.
- **Compare with a model.** 60,000 random operations run on both the store and a
  plain array, with regular reopening and compaction.
- **Fail a write part way.** A file size limit stands in for a full disk. The
  partial record must be rolled back.

`make sanitize` repeats them with AddressSanitizer and
UndefinedBehaviorSanitizer. `make coverage` reports line coverage: 83% of
`kv.c`, 96% of `index.c`, 100% of `crc32.c`. The uncovered lines are mostly
handlers for failed system calls and failed allocations.

`SIGKILL` stops a process, not the machine, so these tests do not prove
durability through a power cut. For that LogKV relies on `fsync`.

## Benchmark

`make bench`, median of three runs on a shared cloud VM (Intel Xeon, 2.1 GHz)
with 13-byte keys and 100-byte values:

| Operation | Rate |
| --- | --- |
| Put, one sync at the end (1,000,000) | 831,000 per second |
| Random get, file in the OS cache (1,000,000) | 676,000 per second |
| Put, synced to disk each time (2,000) | 7,800 per second |
| Reopen a store of 1,000,000 records | 0.62 seconds |

The synced rate depends almost entirely on the disk.

## Limits

- Every key must fit in memory. Values stay on disk.
- One process at a time can open a store (enforced with a file lock), and a
  handle is not safe to share between threads.
- Compaction runs only when asked, and blocks until it is done.
- Damage to the very last record looks the same as an unfinished write, so that
  record is dropped instead of reported.
- Keys are limited to 64 KiB and values to 16 MiB.
