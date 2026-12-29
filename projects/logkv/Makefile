CC      ?= cc
CFLAGS  ?= -O2 -g
WARN     = -std=c11 -Wall -Wextra -Wpedantic -Wshadow -Wconversion
SAN      = -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all
LIB      = src/kv.c src/index.c src/crc32.c
HEADERS  = src/kv.h src/index.h src/crc32.h
B        = build

all: $(B)/logkv

$(B):
	mkdir -p $@

$(B)/logkv: src/main.c $(LIB) $(HEADERS) | $(B)
	$(CC) $(WARN) $(CFLAGS) -o $@ src/main.c $(LIB)

$(B)/test: tests/test_kv.c $(LIB) $(HEADERS) | $(B)
	$(CC) $(WARN) $(CFLAGS) -o $@ tests/test_kv.c $(LIB)

$(B)/test-san: tests/test_kv.c $(LIB) $(HEADERS) | $(B)
	$(CC) $(WARN) $(SAN) -o $@ tests/test_kv.c $(LIB)

$(B)/bench: bench/bench.c $(LIB) $(HEADERS) | $(B)
	$(CC) $(WARN) $(CFLAGS) -o $@ bench/bench.c $(LIB)

test: $(B)/test
	$(B)/test

# The same tests with checks for memory errors, leaks and undefined behaviour
sanitize: $(B)/test-san
	$(B)/test-san

bench: $(B)/bench
	$(B)/bench $(B)/bench.db

# Line coverage of the library, using gcc and gcov
coverage: | $(B)
	rm -f $(B)/*.gcda $(B)/*.gcno
	cd $(B) && gcc -std=c11 -O0 --coverage -o test-cov ../tests/test_kv.c $(addprefix ../,$(LIB))
	$(B)/test-cov
	cd $(B) && gcov -n test-cov-kv.gcda test-cov-index.gcda test-cov-crc32.gcda | grep -A1 "File '../src"

clean:
	rm -rf $(B)

.PHONY: all test sanitize bench coverage clean
